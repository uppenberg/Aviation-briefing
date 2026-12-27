const { test } = require('node:test');
const assert = require('node:assert/strict');

const workerPromise = import('../cloudflare-worker.js').then(module => module.default);

async function withFetch(fakeFetch, action) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  try {
    await action();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('Worker HTTP contract rejects invalid methods and airport identifiers', async () => {
  const worker = await workerPromise;
  const post = await worker.fetch(new Request('https://worker.test/?icao=ESSA', { method: 'POST' }), {});
  assert.equal(post.status, 405);

  const invalid = await worker.fetch(new Request('https://worker.test/?icao=ES1'), {});
  assert.equal(invalid.status, 400);

  const preflight = await worker.fetch(new Request('https://worker.test/', { method: 'OPTIONS' }), {});
  assert.equal(preflight.status, 200);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');
});

test('weather batch returns per-airport METAR and TAF reports for a successful upstream response', async () => {
  const worker = await workerPromise;
  await withFetch(async input => {
    const url = new URL(input);
    const product = url.pathname.endsWith('/taf') ? 'TAF' : 'METAR';
    const report = product === 'TAF'
      ? 'TAF ESSA 271200Z 2712/2812 24012KT 9999 BKN030\nTAF ESNU 271200Z 2712/2812 24012KT 9999 SCT030'
      : 'METAR ESSA 271200Z 24012KT 9999 BKN030 05/02 Q1008\nMETAR ESNU 271200Z 22008KT 9999 SCT040 04/01 Q1007';
    return new Response(report, { status: 200 });
  }, async () => {
    const response = await worker.fetch(new Request('https://worker.test/?product=weather-batch&ids=ESSA,ESNU'), {});
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.match(body.reports.ESSA.metar, /^METAR ESSA/);
    assert.match(body.reports.ESSA.taf, /^TAF ESSA/);
    assert.match(body.reports.ESNU.metar, /^METAR ESNU/);
    assert.match(body.reports.ESNU.taf, /^TAF ESNU/);
  });
});

test('weather batch returns an upstream failure status as a gateway response', async () => {
  const worker = await workerPromise;
  await withFetch(async () => new Response('weather provider unavailable', { status: 503 }), async () => {
    const response = await worker.fetch(new Request('https://worker.test/?product=weather-batch&ids=ESSA'), {});
    assert.equal(response.status, 503);
    assert.match(await response.text(), /Error fetching weather batch/);
  });
});

test('weather batch rejects unsupported products and oversized requests', async () => {
  const worker = await workerPromise;
  const unsupported = await worker.fetch(new Request('https://worker.test/?product=weather-batch&ids=ESSA&products=notam'), {});
  assert.equal(unsupported.status, 400);

  const tooManyCodes = Array.from({ length: 101 }, (_, index) => `A${String(index).padStart(3, '0')}`).join(',');
  const oversized = await worker.fetch(new Request(`https://worker.test/?product=weather-batch&ids=${tooManyCodes}`), {});
  assert.equal(oversized.status, 413);
});

test('AWOS is available only for supported airports and returns a report object', async () => {
  const worker = await workerPromise;
  const unsupported = await worker.fetch(new Request('https://worker.test/?product=awos&icao=TEST'), {});
  assert.equal(unsupported.status, 404);

  await withFetch(async input => {
    const url = new URL(input);
    if (url.hostname === 'wx.awos.se' && url.pathname === '/') {
      return new Response("<script>$('.overview').load('get.aspx?viewId=fixture-view&x=1');</script>", {
        status: 200,
        headers: { 'set-cookie': 'fixture-session=abc; Path=/' }
      });
    }
    return new Response('ESSA METAR 271200Z 24012KT 9999 BKN030', { status: 200 });
  }, async () => {
    const response = await worker.fetch(new Request('https://worker.test/?product=awos&icao=ESSA'), {});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.match((await response.json()).raw, /^ESSA METAR/);
  });
});

test('NOTAM route requires server-side FAA secrets and returns the stable response shape', async () => {
  const worker = await workerPromise;
  const missingSecrets = await worker.fetch(new Request('https://worker.test/?product=notam&icao=ESSA'), {});
  assert.equal(missingSecrets.status, 502);

  await withFetch(async input => {
    const url = new URL(input);
    if (url.hostname === 'api-nms.aim.faa.gov' && url.pathname.endsWith('/auth/token')) {
      return Response.json({ access_token: 'fixture-token', expires_in: 3600 });
    }
    return Response.json({ features: [{ properties: {
      coreNOTAMData: {
        notam: { number: 'A001/26', text: 'RWY work', effectiveStart: '2026-12-27T00:00:00Z' },
        notamTranslation: [{ formattedText: 'RWY work in progress' }]
      }
    } }] });
  }, async () => {
    const response = await worker.fetch(new Request('https://worker.test/?product=notam&icao=ESSA'), {
      FAA_NMS_CLIENT_ID: 'fixture-client',
      FAA_NMS_CLIENT_SECRET: 'fixture-secret'
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body, { allNotams: ['RWY work in progress'], filteredNotams: [] });
  });
});

test('NOTAM route excludes inactive notices and only filters operating-hours notices', async () => {
  const worker = await workerPromise;
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const today = startOfToday.toISOString();
  const yesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const yesterdayEnd = new Date(startOfToday.getTime() - 1000).toISOString();
  const tomorrow = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const nextDay = new Date(startOfToday.getTime() + 48 * 60 * 60 * 1000).toISOString();
  const item = (number, effectiveStart, effectiveEnd, text) => ({ properties: {
    coreNOTAMData: {
      notam: { number, text, effectiveStart, effectiveEnd },
      notamTranslation: [{ formattedText: text }]
    }
  } });
  const fixture = {
    features: [
      item('OPS', today, tomorrow, 'A) ESSA B) 271200 C) 271600 E) HOURS OF SERVICE 0800-1600 UTC'),
      item('PPR', today, tomorrow, 'A) ESSA B) 271200 C) 271600 E) PPR FOR ALL FLIGHTS HOURS OF SERVICE'),
      item('OLD', yesterday, yesterdayEnd, 'A) ESSA B) 261200 C) 261600 E) EXPIRED NOTICE'),
      item('FUTURE', tomorrow, nextDay, 'A) ESSA B) 281200 C) 281600 E) FUTURE NOTICE'),
      item('PERM', today, 'PERM', 'A) ESSA B) 271200 C) PERM E) OPR HR 0800-1600')
    ]
  };

  await withFetch(async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('/auth/token')) return Response.json({ access_token: 'fixture-token', expires_in: 3600 });
    return Response.json(fixture);
  }, async () => {
    const response = await worker.fetch(new Request('https://worker.test/?product=notam&icao=ESSA'), {
      FAA_NMS_CLIENT_ID: 'fixture-client',
      FAA_NMS_CLIENT_SECRET: 'fixture-secret'
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.allNotams.length, 3);
    assert.equal(body.filteredNotams.length, 2);
    assert.ok(body.allNotams.some(notam => notam.includes('PPR FOR ALL FLIGHTS')));
    assert.ok(body.filteredNotams.some(notam => notam.includes('HOURS OF SERVICE')));
    assert.ok(body.filteredNotams.some(notam => notam.includes('OPR HR')));
    assert.ok(body.allNotams.every(notam => !notam.includes('EXPIRED NOTICE') && !notam.includes('FUTURE NOTICE')));
    assert.ok(body.filteredNotams.every(notam => !notam.includes('PPR FOR ALL FLIGHTS')));
  });
});
