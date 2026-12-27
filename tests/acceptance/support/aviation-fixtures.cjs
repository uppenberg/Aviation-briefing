const TEST_NOW = new Date('2026-12-27T12:00:00.000Z');
const day = String(TEST_NOW.getUTCDate()).padStart(2, '0');
const hour = String(TEST_NOW.getUTCHours()).padStart(2, '0');
const nextDay = String(new Date(TEST_NOW.getTime() + 24 * 60 * 60 * 1000).getUTCDate()).padStart(2, '0');

const goodMetar = icao => `METAR ${icao} ${day}${hour}00Z 24012KT 9999 BKN030 05/02 Q1008`;
const goodTaf = icao => `TAF ${icao} ${day}${hour}00Z ${day}${hour}/${nextDay}${hour} 24012KT 9999 BKN030`;
const belowMinimaTaf = icao => `TAF ${icao} ${day}${hour}00Z ${day}${hour}/${nextDay}${hour} 24012KT 1000 BKN003`;

const coordinates = [
  ['TEST', 'small_airport', 59.65, 17.95],
  ['ESSA', 'large_airport', 59.65, 17.95],
  ['ESSB', 'medium_airport', 59.35, 17.94],
  ['ESKN', 'medium_airport', 58.79, 16.91],
  ['ESNU', 'medium_airport', 63.79, 20.28],
  ['ESUP', 'small_airport', 67.25, 23.07],
  ['ZZZZ', 'small_airport', 60.20, 18.20]
];

const airportCsv = [
  'icao_code,gps_code,type,latitude_deg,longitude_deg',
  ...coordinates.map(([icao, type, lat, lon]) => `${icao},${icao},${type},${lat},${lon}`)
].join('\n');

const runwayCsv = [
  'airport_ident,le_ident,le_heading_degT,he_ident,he_heading_degT,closed',
  'TEST,18,180,36,0,0',
  'ESSA,01L,10,19R,190,0',
  'ESSA,08,80,26,260,0',
  'ESSB,12,120,30,300,0',
  'ESKN,09,90,27,270,0'
].join('\n');

const navaidCsv = [
  'associated_airport,magnetic_variation_deg,type,latitude_deg,longitude_deg',
  'TEST,5,VOR,59.65,17.95',
  'ESSA,5,VOR,59.65,17.95',
  'ESSB,5,VOR,59.35,17.94',
  'ESKN,5,VOR,58.79,16.91'
].join('\n');

const notamPayload = {
  allNotams: ['TEST: Runway work in progress.'],
  filteredNotams: ['TEST: Operating hours 0800-1600 UTC.']
};

const awosPayload = {
  raw: 'ESSA METAR 271200Z 24012KT 9999 BKN030 05/02 Q1008',
  retrievedAt: TEST_NOW.getTime()
};

async function installAviationFixtures(page) {
  const requests = [];
  let weatherFailure = false;
  let metarText;
  let tafText;
  let awosPayloadOverride = awosPayload;

  await page.route('https://api.met.no/weatherapi/tafmetar/1.0/**', async route => {
    const url = new URL(route.request().url());
    requests.push({ service: 'weather', product: url.pathname.endsWith('/taf.txt') ? 'taf' : 'metar', url });
    const product = url.pathname.endsWith('/taf.txt') ? 'taf' : 'metar';
    if (weatherFailure) {
      await route.fulfill({ status: 503, contentType: 'text/plain', body: 'Fixture weather outage' });
      return;
    }
    const icaos = (url.searchParams.get('icao') || '').split(',').filter(Boolean);
    const customText = product === 'taf' ? tafText : metarText;
    const body = customText ?? icaos.map(icao => product === 'taf' ? goodTaf(icao) : goodMetar(icao)).join('\n');
    await route.fulfill({ status: 200, contentType: 'text/plain', body });
  });

  await page.route(/https:\/\/[^/]+\.workers\.dev\//, async route => {
    const url = new URL(route.request().url());
    const product = url.searchParams.get('product') || 'metar';
    requests.push({ service: 'worker', product, url });
    if (product === 'notam') {
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, json: notamPayload });
      return;
    }
    if (product === 'awos') {
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, json: awosPayloadOverride });
      return;
    }
    if (product === 'metar-history') {
      const icao = url.searchParams.get('icao') || 'TEST';
      const body = `${goodMetar(icao)}\nMETAR ${icao} ${day}${String(Number(hour) - 1).padStart(2, '0')}00Z 22008KT 9999 SCT040 04/01 Q1007`;
      await route.fulfill({ status: 200, contentType: 'text/plain', headers: { 'Access-Control-Allow-Origin': '*' }, body });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, json: { reports: {} } });
  });

  await page.route('https://davidmegginson.github.io/ourairports-data/**', async route => {
    const url = new URL(route.request().url());
    requests.push({ service: 'ourairports', path: url.pathname, url });
    const body = url.pathname.endsWith('/airports.csv') ? airportCsv
      : url.pathname.endsWith('/navaids.csv') ? navaidCsv
        : runwayCsv;
    await route.fulfill({ status: 200, contentType: 'text/csv', body });
  });

  const chartSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#203735"/><path d="M80 300h640M400 50v500" stroke="#56d9ff" stroke-width="4"/></svg>');
  await page.route('https://aro.lfv.se/tor/nswc2aro.gif**', route =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: chartSvg }));

  await page.addInitScript(testNow => {
    const RealDate = Date;
    let fixedTime = new RealDate(testNow).getTime();
    class FixedDate extends RealDate {
      constructor(...args) { super(...(args.length ? args : [fixedTime])); }
      static now() { return fixedTime; }
    }
    window.Date = FixedDate;
    window.__advanceAviationTestTime = milliseconds => { fixedTime += milliseconds; };
  }, TEST_NOW.toISOString());

  return {
    requests,
    setWeatherFailure(value) { weatherFailure = value; },
    setMetarText(value) { metarText = value; },
    setTafText(value) { tafText = value; },
    setAwosPayload(value) { awosPayloadOverride = value; }
  };
}

async function openApp(page) {
  const fixtures = await installAviationFixtures(page);
  await page.goto('/');
  await page.getByRole('heading', { level: 1 }).waitFor();
  await configureWorker(page);
  return fixtures;
}

function airportCard(page, icao) {
  return page.getByRole('article').filter({
    has: page.getByRole('heading', { name: new RegExp(`^${icao}\\b`) })
  }).first();
}

async function addAirport(page, icao) {
  const field = page.getByRole('searchbox', { name: 'Search airport by ICAO code' });
  await field.fill(icao.toLowerCase());
  await field.press('Enter');
  await airportCard(page, icao.toUpperCase()).waitFor();
  return airportCard(page, icao.toUpperCase());
}

async function configureWorker(page) {
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel(/Password|Worker.*suffix/i).fill('contract-tests');
  await page.getByRole('button', { name: 'Save settings' }).click();
}

module.exports = {
  TEST_NOW,
  addAirport,
  airportCard,
  belowMinimaTaf,
  configureWorker,
  goodMetar,
  goodTaf,
  installAviationFixtures,
  openApp
};
