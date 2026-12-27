# Testing and Verification

This repository's primary regression suite is an implementation-independent
browser acceptance suite. It records user-visible contracts that must survive a
rewrite; it does not load, inspect, import, or call private functions from the
current `app.js` implementation. Tests use roles, labels, user actions, visible
results, and documented backup/HTTP formats. Network providers are replaced by
deterministic fixtures at the browser boundary.

Passing tests are evidence for the cases they assert. They are not proof that
every input, browser, deployment setting, or operational use was verified.

## Test layers

### Acceptance suite — rewrite contract

Playwright runs the static app in Chromium with isolated browser contexts. Each
test starts from a fresh page and uses a controlled fixed time and deterministic
responses for weather, OurAirports, Worker, and NSWC requests. App behavior is
asserted through the UI rather than local-storage keys or application functions.

The suite covers:

- First-use empty state, suggested airport, ICAO validation, case normalization,
  duplicate prevention, add/remove, and built-in airport behavior.
- Group creation, selection, membership rules, rename, color, delete, card and
  group ordering, tab switching, and persistence after reload.
- METAR/TAF display, weather colors, refresh success and failure, retained
  reports, no-current-TAF behavior, flight-window assessment, alternate minima,
  runway wind, and METAR history.
- Nearby search by destination and GPS, radius filtering, empty/error states,
  result ordering, adding a nearby airport, and returning to the briefing.
- Settings validation and persistence, preset merging, backup export/import,
  malformed backups, NOTAM and AWOS panels, and NSWC chart actions.
- Portrait touch viewport basics, service-worker offline app-shell reopen, and
  the user-visible “no update” and “install waiting update” UI flows.

Feature-oriented test files live in `tests/acceptance/`. Shared fixtures only
describe stable external responses and common user actions; individual tests
remain the source of their scenario and assertions.

### Worker route contract tests

`tests/worker-contract.test.cjs` calls the Worker’s exported HTTP `fetch`
interface and mocks its upstream network. It covers method and ICAO validation,
weather batch shape and limits, AWOS allowlisting/report shape, and NOTAM
response shape and missing-secret behavior. It makes no live FAA, AWOS, or
weather requests. It tests the Worker interface, not its private helper layout.

### Legacy implementation tests

The original `tests/*.test.cjs` VM tests remain available as supplementary
characterization of the current code. They load the current `app.js` or `sw.js`
source directly and are therefore not the rewrite contract. During a rewrite,
preserve their valuable edge cases by moving them into the acceptance suite or
other implementation-independent tests; retire a legacy test only after its
behavioral coverage has been carried forward.

## Run locally

Install the pinned dependencies and Chromium once:

```powershell
npm.cmd ci
npx.cmd playwright install chromium
```

Run the primary suite, including Worker contract tests:

```powershell
npm.cmd test
```

Run focused layers or browser profiles:

```powershell
npm.cmd run test:worker
npm.cmd run test:acceptance:desktop
npm.cmd run test:acceptance:mobile
npm.cmd run test:acceptance:pwa
npx.cmd playwright test --grep "nearby search"
```

Run the temporary implementation-dependent suite separately:

```powershell
npm.cmd run test:legacy
```

Open the Playwright HTML report after a run:

```powershell
npx.cmd playwright show-report
```

Playwright starts a dependency-free local HTTP server on port 4173. Set
`TEST_PORT` to use another port if needed. The test runner records traces and
screenshots on failure under the gitignored `test-results/` directory and
creates `playwright-report/` when the HTML reporter is enabled.

Check syntax and whitespace in changed files:

```powershell
node --check app.js && git --no-pager diff --check
```

That exact command is configured for auto-approval in `.vscode/settings.json`.
It checks `app.js` syntax, not the Worker, tests, or other JavaScript files.
The project has no separate build or lint command.

## Independence and test design

- Write tests against a user's available actions and observable outcomes.
  Prefer accessible roles, names, labels, text, downloads, and navigation over
  CSS selectors, internal state, function names, or source-code transformations.
- Do not add a `data-testid` solely to expose internal structure; first ask
  whether the behavior can be selected through a user-facing contract.
- Use fixed fixtures for time-sensitive weather and local network routes for
  third-party integrations. Tests must not depend on live provider availability,
  data freshness, IP/credentials, or unreviewed external changes.
- Keep each browser context isolated. Do not rely on another test's state,
  cookies, storage, route registrations, or ordering.
- Test outcomes and failure/recovery behavior, not internal call sequences.
  Examples include stale/older weather, source errors, malformed import files,
  GPS denial, empty alternate results, and update/offline transitions.
- Derive expectations from user-visible requirements and fixed examples, not by
  reimplementing the production algorithm in the test.
- Keep stubs at external boundaries. If a VM, mock, or emulated device is used,
  state what browser or deployment behavior it cannot establish.
- Use test names as concise scenario statements. Keep setup helpers small and
  avoid abstractions that hide which user action and outcome a case covers.
- Diagnose a red test before changing it. Never weaken an assertion, skip a
  failure, or change expected results only to make the suite green.

## Coverage map and evidence limits

| Area | Automated evidence | Remaining limits |
| --- | --- | --- |
| User briefing and groups | Real Chromium UI flows, persistence, drag ordering | Emulated desktop Chromium only for drag/drop |
| Weather, TAF, runway and history | Browser UI with fixed provider fixtures | Provider production data, terms, and availability are not verified |
| Nearby and GPS | Browser UI, fixture airport coordinates, granted/denied geolocation | Real device GPS accuracy and permission UX are not verified |
| NOTAM and AWOS | Browser UI with Worker fixtures; Worker route contract tests | FAA/AWOS live service, secrets, quotas, and deployed Worker settings are not verified |
| Presets and backups | Browser import/export through user-facing controls | No exhaustive fuzzing of arbitrary JSON sizes or hostile files |
| NSWC and PWA | Chart actions, real-worker offline reopen, latest-version check, and update UI/`SKIP_WAITING` contract using a deterministic worker fixture | Production `sw.js` release-swap/cache activation is only covered by the legacy VM test; not yet a rewrite-independent browser contract. Physical installed PWA and OS lifecycle are not verified |
| Mobile layout | Emulated iPhone portrait/touch smoke checks | Not physical-device certification or full accessibility conformance |

`test:legacy` contains more timing/cache characterization for the old
implementation, but it does not become evidence that a rewritten implementation
preserves behavior unless equivalent assertions are moved to the independent
suite.

## Manual smoke checks

Use a real browser on the normal HTTPS/localhost host when a change depends on
native keyboard behavior, actual chart/AWOS touch gestures, screen-reader output,
real connectivity, or deployed Worker settings. Record browser/device, viewport,
input method, and the exact behavior observed. For release-sensitive changes,
check installed-PWA relaunch and update on the intended device separately.

Never claim a deployed Worker, real provider response, physical device, or
production release was verified from mocked or emulated tests.

## Verification reporting

For a change or review, report:

- Scope and contract assumptions.
- Test files added or changed and user-visible behaviors covered.
- Exact commands and pass/fail/skip counts.
- Manual checks performed and their environment.
- Failures, unverified behaviors, and checks not run, with reasons.
- Whether evidence came from the independent acceptance suite, the Worker
  contract suite, legacy VM tests, or manual checks.

## Official Playwright guidance

- [Playwright best practices](https://playwright.dev/docs/best-practices)
- [Mocking API requests](https://playwright.dev/docs/mock)
- [Playwright web server configuration](https://playwright.dev/docs/test-webserver)
