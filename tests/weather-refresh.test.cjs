// Exercise the real weather cache, request queue, state update and card markup.
// Only external responses and unrelated chart/NOTAM services are replaced.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const source = process.env.REFRESH_TEST_HEAD
  ? execFileSync('git', ['show', 'HEAD:app.js'], { encoding: 'utf8' })
  : fs.readFileSync('app.js', 'utf8');

function setup({ now = '2026-11-19T12:19:59Z', batch = true } = {}) {
  let clock = Date.parse(now);
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return clock; }
  }
  const storage = new Map([['aviation-briefing-worker-name-suffix', 'test-suffix']]);
  const nodes = new Map();
  const getElementById = id => {
    if (!nodes.has(id)) nodes.set(id, {
      innerHTML: '', textContent: '', classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {}, removeAttribute() {}, querySelectorAll: () => []
    });
    return nodes.get(id);
  };
  const requests = [];
  const metar = 'METAR ESSA 191220Z 24012KT 9999 BKN030 05/02 Q1008';
  const taf = 'TAF ESSA 191220Z 1912/2012 24012KT 9999 BKN030';
  const context = vm.createContext({
    window: {}, document: { addEventListener() {}, getElementById },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    Date: Clock, URL, console, performance, AbortController,
    setTimeout: callback => { queueMicrotask(callback); return 1; }, clearTimeout() {},
    fetch: async value => {
      const url = new URL(value);
      requests.push(url);
      const product = url.searchParams.get('product') || 'metar';
      if (product === 'weather-batch' && !batch) return { status: 404, ok: false, text: async () => '' };
      const body = product === 'weather-batch' ? JSON.stringify({ reports: { ESSA: { metar, taf } } }) : product === 'taf' ? taf : metar;
      return { status: 200, ok: true, text: async () => body };
    }
  });
  vm.runInContext(source, context);
  vm.runInContext(`
    state.airports = [{ icao: 'ESSA',
      metar: { raw: 'METAR ESSA 191200Z 18005KT 9999 SCT040 04/02 Q1007', time: '191200Z' },
      taf: { raw: 'TAF ESSA 190920Z 1909/2009 18005KT 9999 SCT040', time: '190920Z' }
    }];
    state.groups = [{ id: 'test', name: 'Test', airports: ['ESSA'] }];
    state.activeGroup = 'test';
    scheduleMetarExpiry = () => {};
    refreshNswc = async () => true;
    refreshOwnedAwos = async () => 0;
    fetchFreshNotams = async () => null;
    fetchOurAirportsRunways = async () => [];
    fetchOurAirportsVariation = async () => null;
    logInfo = () => {};
    weatherSources = () => ['worker'];
    renderCards();
  `, context);
  return {
    context, requests, storage,
    advance: ms => { clock += ms; },
    refresh: () => vm.runInContext('refreshAll()', context),
    text: () => getElementById('airport-grid').innerHTML.replace(/<[^>]*>/g, ''),
    saved: () => JSON.parse(storage.get('aviation-briefing-v2')),
    metar, taf
  };
}

test('worker URL requires a configured valid suffix', () => {
  const app = setup();
  assert.equal(vm.runInContext('workerUrl().hostname', app.context), 'metar-proxy-test-suffix.uppenberg1.workers.dev');
  app.storage.delete('aviation-briefing-worker-name-suffix');
  assert.throws(() => vm.runInContext('workerUrl()', app.context), /Settings/);
  app.storage.set('aviation-briefing-worker-name-suffix', 'bad.example');
  assert.throws(() => vm.runInContext('workerUrl()', app.context), /Settings/);
});

test('keeps signed weather tokens together when formatting METAR', () => {
  const app = setup();
  const markup = vm.runInContext("formatWeatherMarkup('METAR ESNU 161120Z 00000KT 9999 -FZRA FEW009')", app.context);
  assert.match(markup, /<span class="weather-token-nowrap">-FZRA<\/span>/);
});

for (const batch of [true, false]) {
  test(`first card displays fetched METAR/TAF on first refresh (${batch ? 'batch' : 'fallback'})`, async () => {
    const app = setup({ now: '2026-11-19T12:21:00Z', batch });
    await app.refresh();
    assert.ok(app.requests.length > 0);
    assert.ok(app.text().includes(app.metar));
    assert.ok(app.text().includes(app.taf));
    assert.equal(app.saved().airports[0].metar.raw, app.metar);
    assert.equal(app.saved().airports[0].taf.raw, app.taf);
  });
}

test('first card displays newer local cached text on first refresh without a request', async () => {
  const app = setup();
  for (const product of ['metar', 'taf']) {
    app.storage.set(`aviation-briefing-weather-ESSA-${product}`, JSON.stringify({ raw: app[product], time: '191220Z' }));
  }
  await vm.runInContext('refreshAll({ quiet: true })', app.context);
  assert.equal(app.requests.length, 0);
  assert.ok(app.text().includes(app.metar));
  assert.ok(app.text().includes(app.taf));
});

test('startup keeps the newest saved report when forced weather refresh fails', async () => {
  const app = setup();
  const saved = {
    airports: [{
      icao: 'ESSA',
      metar: { raw: 'METAR ESSA 191100Z 18005KT 9999 SCT040', time: '191100Z' },
      taf: { raw: 'TAF ESSA 190900Z 1909/2009 18005KT 9999 SCT040', time: '190900Z' }
    }],
    groups: [{ id: 'test', name: 'Test', airports: ['ESSA'] }],
    activeGroup: 'test'
  };
  app.storage.set('aviation-briefing-v2', JSON.stringify(saved));
  app.storage.set('aviation-briefing-weather-ESSA-metar', JSON.stringify({
    raw: 'METAR ESSA 191218Z 24012KT 9999 BKN030', time: '191218Z'
  }));
  app.storage.set('aviation-briefing-weather-ESSA-taf', JSON.stringify({
    raw: 'TAF ESSA 191100Z 1911/2011 24012KT 9999 BKN030', time: '191100Z'
  }));
  vm.runInContext(`
    ensureBuiltinGroups = () => {};
    ensureAirportGroupMembership = () => {};
    saveState = () => {};
    loadState();
  `, app.context);
  app.context.fetch = async () => { throw new Error('offline'); };

  await vm.runInContext('refreshAll({ quiet: true, forceWeather: true })', app.context);
  assert.equal(vm.runInContext('state.airports[0].metar.raw', app.context), 'METAR ESSA 191218Z 24012KT 9999 BKN030');
  assert.equal(vm.runInContext('state.airports[0].taf.raw', app.context), 'TAF ESSA 191100Z 1911/2011 24012KT 9999 BKN030');
  assert.equal((app.text().match(/\[ERROR\]/g) || []).length, 2);
});

for (const batch of [true, false]) {
  test(`forced refresh rejects old provider reports (${batch ? 'batch' : 'single-airport fallback'})`, async () => {
    const app = setup({ now: '2026-11-19T12:21:00Z', batch });
    const reports = {
      metar: 'METAR ESSA 191000Z 18005KT 9999 SCT040',
      taf: 'TAF ESSA 190800Z 1908/2008 18005KT 9999 SCT040'
    };
    app.context.fetch = async value => {
      const url = new URL(value);
      app.requests.push(url);
      const product = url.searchParams.get('product') || 'metar';
      if (product === 'weather-batch' && !batch) return { status: 404, ok: false, text: async () => '' };
      const body = product === 'weather-batch'
        ? JSON.stringify({ reports: { ESSA: reports } })
        : reports[product];
      return { status: 200, ok: true, text: async () => body };
    };

    await vm.runInContext('refreshAll({ quiet: true, forceWeather: true })', app.context);
    assert.equal(vm.runInContext('state.airports[0].metar.raw', app.context), 'METAR ESSA 191200Z 18005KT 9999 SCT040 04/02 Q1007');
    assert.equal(vm.runInContext('state.airports[0].taf.raw', app.context), 'TAF ESSA 190920Z 1909/2009 18005KT 9999 SCT040');
    assert.equal((app.text().match(/\[ERROR\]/g) || []).length, 0);
  });
}

test('an expired provider TAF keeps the EXPIRED tag without creating an ERROR tag', async () => {
  const app = setup({ now: '2026-11-19T12:21:00Z' });
  const expiredTaf = 'TAF ESSA 190800Z 1908/1910 18005KT 9999 SCT040';
  vm.runInContext(`state.airports[0].taf = { raw: ${JSON.stringify(expiredTaf)}, time: '190800Z' };`, app.context);
  const statuses = [];
  app.context.showStatus = (...args) => statuses.push(args);
  app.context.fetch = async value => {
    const url = new URL(value);
    app.requests.push(url);
    return {
      status: 200,
      ok: true,
      text: async () => JSON.stringify({
        reports: { ESSA: { metar: app.metar, taf: expiredTaf } }
      })
    };
  };

  await vm.runInContext('refreshAll({ quiet: true, forceWeather: true })', app.context);
  assert.equal((app.text().match(/\[EXPIRED\]/g) || []).length, 1);
  assert.equal((app.text().match(/\[ERROR\]/g) || []).length, 0);
  assert.equal(vm.runInContext('Number.isFinite(state.airports[0].taf.unavailableAt)', app.context), true);
  assert.equal(statuses.length, 0);
});

test('no current TAF retains an expired saved TAF and caches its availability check', async () => {
  const app = setup({ now: '2026-11-19T12:21:00Z' });
  const expiredTaf = 'TAF ESSA 190800Z 1908/1910 18005KT 9999 SCT040';
  vm.runInContext(`state.airports[0].taf = { raw: ${JSON.stringify(expiredTaf)}, time: '190800Z' };`, app.context);
  app.context.fetch = async value => {
    const url = new URL(value);
    app.requests.push(url);
    return {
      status: 200,
      ok: true,
      text: async () => JSON.stringify({
        reports: { ESSA: { metar: app.metar, taf: '' } }
      })
    };
  };

  await vm.runInContext('refreshAll({ quiet: true, forceWeather: true })', app.context);
  const checkedAt = Date.parse('2026-11-19T12:21:00Z');
  assert.equal(vm.runInContext('state.airports[0].taf.raw', app.context), expiredTaf);
  assert.equal(vm.runInContext('state.airports[0].taf.unavailableAt', app.context), checkedAt);
  assert.equal(app.saved().airports[0].taf.unavailableAt, checkedAt);
  assert.equal((app.text().match(/\[EXPIRED\]/g) || []).length, 1);
  assert.equal((app.text().match(/\[ERROR\]/g) || []).length, 0);

  const requestsAfterCheck = app.requests.length;
  await vm.runInContext('refreshAll({ quiet: true })', app.context);
  assert.equal(app.requests.length, requestsAfterCheck, 'the no-TAF result is reused during its cache window');
});

test('a 27-minute METAR is accepted before the expired-report threshold', async () => {
  const app = setup({ now: '2026-11-19T12:47:00Z' });
  const reports = {
    metar: 'METAR ESSA 191220Z 24012KT 9999 BKN030',
    taf: 'TAF ESSA 191220Z 1912/2012 24012KT 9999 BKN030'
  };
  app.context.fetch = async value => {
    const url = new URL(value);
    app.requests.push(url);
    return { status: 200, ok: true, text: async () => JSON.stringify({ reports: { ESSA: reports } }) };
  };

  await vm.runInContext('refreshAll({ quiet: true, forceWeather: true })', app.context);
  assert.equal(vm.runInContext('state.airports[0].metar.raw', app.context), reports.metar);
  assert.equal((app.text().match(/\[ERROR\]/g) || []).length, 0);
});

test('a fresh but older provider response cannot replace a newer local report', async () => {
  const app = setup({ now: '2026-11-19T12:21:00Z' });
  const latest = {
    metar: 'METAR ESSA 191205Z 24012KT 9999 BKN030',
    taf: 'TAF ESSA 191100Z 1911/2011 24012KT 9999 BKN030'
  };
  const older = {
    metar: 'METAR ESSA 191204Z 18005KT 9999 SCT040',
    taf: 'TAF ESSA 191059Z 1910/2010 18005KT 9999 SCT040'
  };
  vm.runInContext(`
    state.airports[0].metar = { raw: ${JSON.stringify(latest.metar)}, time: '191205Z' };
    state.airports[0].taf = { raw: ${JSON.stringify(latest.taf)}, time: '191100Z' };
  `, app.context);
  for (const product of ['metar', 'taf']) {
    app.storage.set(`aviation-briefing-weather-ESSA-${product}`, JSON.stringify({
      raw: latest[product], time: product === 'metar' ? '191205Z' : '191100Z'
    }));
  }
  app.context.fetch = async value => {
    const url = new URL(value);
    app.requests.push(url);
    return {
      status: 200,
      ok: true,
      text: async () => JSON.stringify({ reports: { ESSA: older } })
    };
  };

  await vm.runInContext('refreshAll({ quiet: true, forceWeather: true })', app.context);
  assert.equal(vm.runInContext('state.airports[0].metar.raw', app.context), latest.metar);
  assert.equal(vm.runInContext('state.airports[0].taf.raw', app.context), latest.taf);
  assert.equal((app.text().match(/\[ERROR\]/g) || []).length, 0);
});

test('manual refresh fetches active-tab weather before the cache age threshold', async () => {
  const app = setup();
  await app.refresh();
  assert.ok(app.requests.length > 0, 'manual refresh requests current weather');
  assert.ok(app.text().includes(app.metar));
  assert.ok(app.text().includes(app.taf));
});
test('first card shows fetched text while unrelated AWOS is still pending', async () => {
  const app = setup({ now: '2026-11-19T12:21:00Z' });
  vm.runInContext('refreshOwnedAwos = () => new Promise(resolve => { globalThis.finishAwos = resolve; });', app.context);
  const pending = app.refresh();
  await new Promise(resolve => setImmediate(resolve));
  try {
    assert.equal(app.saved().airports[0].metar.raw, app.metar);
    assert.equal(app.saved().airports[0].taf.raw, app.taf);
    assert.ok(app.text().includes(app.metar), 'cached METAR must already be in the rendered card');
    assert.ok(app.text().includes(app.taf), 'cached TAF must already be in the rendered card');
  } finally {
    app.context.finishAwos(0);
    await pending;
  }
});

test('ESNU first in the Umeå preset updates on the first refresh', async () => {
  const app = setup({ now: '2026-11-19T12:21:00Z' });
  const preset = JSON.parse(fs.readFileSync('presets/umea.json', 'utf8'));
  app.context.presetGroup = preset.groups[0];
  app.context.fetch = async value => {
    const url = new URL(value);
    app.requests.push(url);
    const reports = Object.fromEntries(url.searchParams.get('ids').split(',').map(icao => [icao, {
      metar: app.metar.replace('ESSA', icao), taf: app.taf.replace('ESSA', icao)
    }]));
    return { ok: true, status: 200, text: async () => JSON.stringify({ reports }) };
  };
  vm.runInContext(`
    const old = state.airports[0];
    state.groups = [presetGroup];
    state.activeGroup = presetGroup.id;
    state.airports = presetGroup.airports.map(icao => ({
      icao, metar: { ...old.metar, raw: old.metar.raw.replace('ESSA', icao) },
      taf: { ...old.taf, raw: old.taf.raw.replace('ESSA', icao) }
    }));
    ensureBuiltinGroups();
    renderCards();
  `, app.context);
  await app.refresh();
  const text = app.text();
  assert.ok(text.indexOf('ESNU') < text.indexOf('ESNZ'));
  assert.ok(text.includes(app.metar.replace('ESSA', 'ESNU')));
  assert.ok(text.includes(app.taf.replace('ESSA', 'ESNU')));
  assert.equal(app.saved().airports[0].icao, 'ESNU');
  assert.equal(app.saved().airports[0].metar.raw, app.metar.replace('ESSA', 'ESNU'));
});

function setupExpiredHttpCache(batch = true) {
  const app = setup({ now: '2026-11-19T12:21:00Z' });
  let elapsed = 0;
  const fresh = { metar: app.metar.replace('ESSA', 'ESNU'), taf: app.taf.replace('ESSA', 'ESNU') };
  const old = { metar: 'METAR ESNU 191100Z 18005KT 9999 SCT040 04/02 Q1007', taf: 'TAF ESNU 190900Z 1909/2009 18005KT 9999 SCT040' };
  vm.runInContext(`
    state.airports = [{ icao: 'ESNU', metar: { raw: ${JSON.stringify(old.metar)}, time: '191100Z' }, taf: { raw: ${JSON.stringify(old.taf)}, time: '190900Z' } }];
    state.groups[0].airports = ['ESNU'];
    renderCards();
  `, app.context);
  app.context.fetch = async (value, options = {}) => {
    const url = new URL(value);
    app.requests.push(url);
    // A still-fresh HTTP response can contain an expired observation.
    const useCached = elapsed < 60000 && !['no-store', 'reload', 'no-cache'].includes(options.cache);
    const report = useCached ? old : fresh;
    const product = url.searchParams.get('product') || 'metar';
    if (product === 'weather-batch' && !batch) return { ok: false, status: 404, text: async () => '' };
    const body = product === 'weather-batch' ? JSON.stringify({ reports: { ESNU: report } }) : report[product];
    return { ok: true, status: 200, text: async () => body };
  };
  return { app, fresh, old, elapse(ms) { elapsed += ms; app.advance(ms); } };
}

test('ESNU shows fresh weather at startup and after tab switches despite an expired HTTP-cached report', async () => {
  const { app, fresh, elapse } = setupExpiredHttpCache();
  await vm.runInContext('refreshAll({ quiet: true })', app.context);
  assert.ok(app.text().includes(fresh.metar));
  assert.ok(!app.text().includes('[EXPIRED]'));
  vm.runInContext(`
    state.groups.push({ id: 'other', name: 'Other', airports: [] });
    state.activeGroup = 'other'; renderCards();
    state.activeGroup = 'test'; renderCards();
  `, app.context);
  assert.ok(app.text().includes(fresh.metar));
  elapse(61000);
  await app.refresh();
  assert.ok(app.text().includes(fresh.metar));
});

test('single-airport fallback also bypasses the expired ESNU HTTP response at startup', async () => {
  const { app, fresh } = setupExpiredHttpCache(false);
  await vm.runInContext('refreshAll({ quiet: true })', app.context);
  assert.ok(app.text().includes(fresh.metar), 'expired local weather must trigger a network fetch, not reuse an HTTP response');
});

test('reports from the 13th are expired and refreshed on November 29', async () => {
  const app = setup({ now: '2026-11-29T17:02:00Z' });
  vm.runInContext(`
    state.airports[0].metar = { raw: 'METAR ESSA 131720Z 03007KT 9999', time: '131720Z', retrievedAt: Date.now() };
    state.airports[0].taf = { raw: 'TAF ESSA 131430Z 1315/1324 03012KT', time: '131430Z', retrievedAt: Date.now() };
    renderCards();
  `, app.context);
  assert.equal((app.text().match(/\[EXPIRED\]/g) || []).length, 2);
  await app.refresh();
  assert.ok(app.requests.length > 0, 'old reports must not prevent a network request');
});

test('report time resolves across month boundaries and tolerates small clock differences', () => {
  const app = setup({ now: '2026-12-01T00:03:00Z' });
  assert.equal(vm.runInContext("weatherReportDate('302350Z').toISOString()", app.context), '2026-11-30T23:50:00.000Z');
  assert.equal(vm.runInContext("weatherReportDate('010005Z').toISOString()", app.context), '2026-12-01T00:05:00.000Z');
});

test('reusing a cached report preserves its original retrieval time', async () => {
  const app = setup();
  const original = Date.parse('2026-11-19T12:15:00Z');
  vm.runInContext(`state.airports[0].metar.retrievedAt = ${original}`, app.context);
  await vm.runInContext('refreshAll({ quiet: true })', app.context);
  assert.equal(app.saved().airports[0].metar.retrievedAt, original);
});

test('startup fetches despite fresh cached reports and shows them until the response arrives', async () => {
  const app = setup();
  app.context.fetch = async value => {
    const url = new URL(value);
    app.requests.push(url);
    await new Promise(resolve => { (app.context.releaseWeather ||= []).push(resolve); });
    return { ok: true, status: 200, text: async () => JSON.stringify({ reports: { ESSA: { metar: app.metar, taf: app.taf } } }) };
  };
  const pending = vm.runInContext('refreshAll({ quiet: true, forceWeather: true })', app.context);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(app.requests.length > 0, 'startup must request fresh weather');
  assert.ok(app.text().includes('191200Z'), 'saved METAR remains visible while fetching');
  assert.ok(app.text().includes('190920Z'), 'saved TAF remains visible while fetching');
  while (app.context.releaseWeather?.length) {
    app.context.releaseWeather.splice(0).forEach(resolve => resolve());
    await new Promise(resolve => setImmediate(resolve));
  }
  await pending;
  assert.ok(app.text().includes(app.metar));
  assert.ok(app.text().includes(app.taf));
});

test('failed forced startup refresh retains saved weather and existing error indicators', async () => {
  const app = setup();
  app.context.fetch = async () => { throw new Error('offline'); };
  await vm.runInContext('refreshAll({ quiet: true, forceWeather: true })', app.context);
  assert.ok(app.text().includes('191200Z'));
  assert.ok(app.text().includes('190920Z'));
  assert.equal((app.text().match(/\[ERROR\]/g) || []).length, 2);
});
