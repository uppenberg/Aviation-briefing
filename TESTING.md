# Testing and verification

Use this guide when adding or changing tests, investigating a failing test, or reporting verification for a change. Treat user-visible behavior as the contract. The acceptance suite is the primary regression suite; Worker contract tests verify its HTTP interface. Legacy VM tests characterize the current implementation only.

## Verification workflow

1. **Map the change to a contract.** Identify the user action, expected visible result, and relevant failure or recovery behavior. Read the closest existing spec and shared fixture before adding another abstraction.
2. **Choose the narrowest relevant suite.** Use the commands below. Run the full `npm.cmd test` suite for broad regression confidence when the change crosses layers or its impact is unclear.
3. **Diagnose red before editing.** Determine whether the product behavior, test setup, fixture, or expectation is wrong. Fix the cause; keep the assertion aligned with the contract.
4. **Report evidence precisely.** State exact commands and pass/fail/skip counts, what behavior they cover, and material limits or checks not run. Distinguish acceptance, Worker, legacy, and manual evidence.

Done means the relevant checks have completed, failures have been diagnosed, and the report separates verified behavior from unverified behavior. A passing suite is evidence only for the cases it asserts.

## Test layers

### Browser acceptance — rewrite contract

Specs in `tests/acceptance/` run the static app in Chromium with isolated browser contexts. They exercise user-facing actions and results, not private functions or local-storage keys. Time and external responses are controlled at the browser boundary; tests do not require live providers.

Coverage includes first use and airport management; groups and persistence; weather, TAF, runway and history; nearby search and GPS; settings, presets and backup import/export; NOTAM, AWOS and NSWC panels; and mobile/PWA flows. Check the existing specs before adding coverage so each scenario remains explicit and does not duplicate an existing contract.

### Worker route contract

`tests/worker-contract.test.cjs` calls the Worker’s exported HTTP `fetch` interface with upstream network mocks. It covers method and ICAO validation, weather batch shape and limits, AWOS allowlisting/report shape, and NOTAM response shape and missing-secret behavior. It verifies the HTTP contract, not private helper layout or live services.

### Legacy implementation tests

`tests/*.test.cjs` (excluding `worker-contract.test.cjs`) load current `app.js` or `sw.js` source in a VM. Use them as supplementary characterization, not rewrite-contract evidence. When preserving a valuable behavior, move its assertion to an implementation-independent suite before retiring the legacy test.

## Commands

Install pinned dependencies and Chromium when setting up a fresh checkout:

```powershell
npm.cmd ci
npx.cmd playwright install chromium
```

Run all primary checks (Worker, then acceptance):

```powershell
npm.cmd test
```

Run a focused layer or profile:

```powershell
npm.cmd run test:worker
npm.cmd run test:acceptance:desktop
npm.cmd run test:acceptance:mobile
npm.cmd run test:acceptance:pwa
npx.cmd playwright test --grep "nearby search"
```

Run legacy characterization separately:

```powershell
npm.cmd run test:legacy
```

Open the HTML report after a run when needed:

```powershell
npx.cmd playwright show-report
```

Playwright serves the app on port 4173; set `TEST_PORT` to choose another port. Failure traces and screenshots go to the gitignored `test-results/` directory. CI uses the HTML reporter.

The repository has no separate build or lint command. The configured syntax check covers only `app.js`, and is not a substitute for tests:

```powershell
node --check app.js && git --no-pager diff --check
```

## Test design rules

- Express the contract through available user actions and observable outcomes: accessible roles, names, labels, text, downloads, and navigation.
- Keep each browser context independent of other tests’ state, cookies, routes, or ordering.
- Stub external boundaries with fixed fixtures. Do not rely on live provider availability, freshness, credentials, IP address, or unreviewed external changes.
- Cover meaningful outcomes and recovery paths (for example stale data, source errors, malformed imports, GPS denial, empty results, and update/offline transitions) where relevant to the change.
- Derive expected results from requirements and fixed examples; do not reproduce the production algorithm in the test.
- Keep scenario names concise and setup helpers small enough that the user action and expected result remain apparent.
- Prefer existing user-facing selectors. Add a `data-testid` only when the behavior cannot be selected reliably through the user-facing contract.
- Diagnose a failing assertion against the contract before changing it. Preserve the assertion’s strength; do not skip failures or alter expected behavior just to obtain a green run.
- When a VM, mock, or emulated device is used, state which real browser, provider, device, or deployment behavior it cannot establish.

## Evidence limits

| Area | Automated evidence | Not established by these checks |
| --- | --- | --- |
| Briefing and groups | Chromium UI flows, persistence, drag ordering | Native desktop drag/drop behavior beyond emulated Chromium |
| Weather, TAF, runway and history | Browser UI with fixed provider fixtures | Production data, terms, or provider availability |
| Nearby and GPS | Browser UI with fixture coordinates and granted/denied geolocation | Physical GPS accuracy or native permission UX |
| NOTAM and AWOS | Browser UI with Worker fixtures and Worker route contract tests | Live FAA/AWOS services, secrets, quotas, or deployed Worker settings |
| Presets and backups | User-facing import/export flows | Exhaustive fuzzing of arbitrary JSON sizes or hostile files |
| NSWC and PWA | Chart actions, offline app-shell reopen, latest-version check, and update UI/`SKIP_WAITING` contract using a deterministic Worker fixture | Production `sw.js` release-swap/cache activation as an independent browser contract; physical installed-PWA and OS lifecycle |
| Mobile layout | Emulated iPhone portrait/touch smoke checks | Physical-device certification or full accessibility conformance |

The legacy suite contains additional timing/cache characterization, but it does not establish rewrite compatibility unless equivalent assertions are in the independent suite.

## Manual checks

Use a real browser on the normal HTTPS/localhost host when a change depends on native keyboard behavior, actual chart/AWOS touch gestures, screen-reader output, real connectivity, or deployed Worker settings. Record browser/device, viewport, input method, and the exact behavior observed. For release-sensitive changes, separately check installed-PWA relaunch and update on the intended device.

Never report a deployed Worker, real provider response, physical device, or production release as verified based only on mocked or emulated tests.

## Further reading

- [Playwright best practices](https://playwright.dev/docs/best-practices)
- [Mocking API requests](https://playwright.dev/docs/mock)
- [Playwright web server configuration](https://playwright.dev/docs/test-webserver)
