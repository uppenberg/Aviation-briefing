# Aviation Briefing

## Weather sources

TAF and METAR sources are configured near the top of `app.js`:

```js
const WEATHER_SOURCE_ORDER = ['metnorway', 'worker'];
const WEATHER_SOURCE_TIMEOUT_MS = 5000;
const MET_NORWAY_REQUEST_INTERVAL_MS = 100;
```

The first entry is tried first for METAR, TAF, and METAR history. If it times out, fails, or has no report, the next entry is tried. Change the array order to change priority. Use `['metnorway']` to get weather only from MET Norway without sending weather requests through the Cloudflare Worker. The Worker remains configured separately for NOTAM and AWOS requests. METAR history returns up to 10 recent reports; with MET Norway, international airport history covers the latest 24 hours.

Each source request has a timeout set by `WEATHER_SOURCE_TIMEOUT_MS`; the fallback source gets the same timeout. Cached reports that are still fresh are reused without contacting either source.

`MET_NORWAY_REQUEST_INTERVAL_MS` controls spacing between MET Norway requests. The Cloudflare Worker keeps its separate one-second interval. MET Norway's terms require keeping application traffic below 20 requests per second and respecting response caching headers, so requests remain serialized.

If all configured weather sources return successfully but no TAF report exists for an airport with no previously saved TAF, the app shows `No TAF available.` without marking it as an error. That empty result is cached for the normal TAF refresh age (three hours). If a previous TAF is saved, an unsuccessful refresh remains an error and keeps the saved report visible.

MET Norway requests use the Tafmetar API directly from the browser with simple GET requests and no custom headers, avoiding CORS preflight requests. MET Norway permits low-volume simple cross-origin JavaScript requests and uses the browser-supplied `Origin` header to identify the site. Direct requests also expose the user's IP address to MET Norway. The service terms ask applications to cache responses and attribute the data. The app retains its local weather cache and identifies MET Norway alongside AviationWeather.gov in the footer.

MET Norway does not hold TAF/METAR for every international airport, and non-Norwegian reports are retained for 24 hours. Its Tafmetar service is also marked as deprecated in favor of a future IWXXM/SWIM service. The app adds the standard `METAR` or `TAF` prefix to MET Norway text when needed by its existing report parser.

Sources:

- [MET Norway Tafmetar API](https://api.met.no/weatherapi/tafmetar/1.0/documentation)
- [MET Weather API terms of service](https://docs.api.met.no/doc/TermsOfService)
- [AviationWeather.gov Data API](https://aviationweather.gov/data/api/)
