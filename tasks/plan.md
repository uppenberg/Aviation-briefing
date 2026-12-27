# Implementation Plan: Aviation Briefing Code Quality

## Overview

Address the concrete review findings in small, behavior-preserving slices: clarify the Cloudflare Worker access model, add regression coverage around the Worker and current weather behavior, simplify dense state/rendering code, and separate the TAF assessment and refresh orchestration from the main browser script where a real seam exists. The goal is lower nesting and clearer ownership, not a rewrite or a line-count target.

## Scope and non-goals

- Preserve existing airport, weather, NOTAM, AWOS, PWA update, and offline behavior unless a security decision explicitly changes access behavior.
- Do not claim that a Worker URL suffix or `Origin` header is authentication.
- Do not introduce generic frameworks, ports, factories, or adapter layers with only one implementation.
- Keep Worker deployment configuration separate from browser-only code and document manual Cloudflare steps if repository configuration cannot express them.
- Do not restructure CSS or HTML unrelated to the findings.

## Architecture Decisions

- Keep the app dependency-free and compatible with the existing classic-script PWA unless a focused module extraction proves a clearer seam.
- Move pure TAF parsing/assessment behind an interface that accepts report text and an explicit time window; keep DOM rendering and application state in `app.js`.
- Treat weather source requests as external dependencies. Preserve existing source ordering, cache semantics, request serialization, and fallback behavior while simplifying orchestration.
- Resolve Worker exposure before changing the UI label or claiming protection. A static browser app cannot keep a shared credential secret. Choose between private Cloudflare Access, an actual authenticated server-side flow, or accepting a public endpoint with explicit rate limiting/abuse controls.
- Use behavior-oriented tests at module interfaces. Avoid tests that require restructuring production code solely to expose internal functions.

## Dependency Order

```text
Baseline and Worker access decision
        ├── Worker access controls + Worker regression tests
        └── App regression tests
                 ├── TAF module extraction + tests
                 ├── render/event-handler separation
                 └── weather batch orchestration simplification
```

## Task List

### Phase 1: Baseline and security decision

#### Task 1: Capture the current verification baseline

**Description:** Confirm the existing Node test invocation and syntax-check commands before changing behavior. Record any pre-existing failures separately from implementation work.

**Acceptance criteria:**
- [ ] Existing `node:test` files can be run directly without adding a package manager or dependency.
- [ ] The chosen focused commands and current results are recorded in the PR/task notes.
- [ ] No production files are changed in this task.

**Verification:** Run the existing tests with Node's test runner and run `node --check app.js`; use the VS Code-approved `node --check app.js && git --no-pager diff --check` command for the final app syntax/diff check.

**Dependencies:** None.

**Files likely touched:** None (baseline only).

**Estimated scope:** Small.

#### Task 2: Decide and document the Worker access model

**Description:** Choose how the personal static PWA is allowed to call the Worker. Document whether it will be private through Cloudflare Access, use a real authenticated flow, or remain public with rate limiting and abuse controls. Make clear what the current Worker suffix does and does not protect.

**Acceptance criteria:**
- [ ] Decision names the threat model and whether NOTAM/AWOS endpoints are intended to be public.
- [ ] The decision does not describe User-Agent filtering, CORS, or an obscure URL as authentication.
- [ ] Required Cloudflare configuration and any user-facing setup impact are listed before implementation.

**Verification:** Review the decision against the static-client constraint and the deployed Worker route; confirm a browser-held shared secret is not presented as confidential.

**Dependencies:** Task 1.

**Files likely touched:** `tasks/plan.md` (decision recorded here; implementation docs/config may be identified after the choice).

**Estimated scope:** Small.

### Checkpoint: Phase 1

- [ ] Baseline is known.
- [ ] Worker access model is explicit; security implementation is not guessed.

### Phase 2: Worker safety and regression coverage

#### Task 3: Add Worker route regression tests

**Description:** Add a Worker test harness using mocked `fetch` and the standard `node:test` runner to cover method handling, product validation, batch-size validation, unsupported products, AWOS allowlisting, NOTAM error handling, and expected cache/CORS headers.

**Acceptance criteria:**
- [ ] Tests exercise the exported Worker `fetch` handler, not copied helper logic.
- [ ] Tests cover both allowed and rejected cases for each route family.
- [ ] Tests do not require live FAA, AWOS, or AviationWeather.gov requests.

**Verification:** Run the new Worker test file and the existing test suite.

**Dependencies:** Task 2.

**Files likely touched:** `tests/cloudflare-worker.test.cjs`, `cloudflare-worker.js` only if a minimal testability adjustment is required.

**Estimated scope:** Small.

#### Task 4: Implement the selected Worker access/abuse controls

**Description:** Apply the access decision from Task 2. Prefer platform-native access/rate limiting where appropriate; do not rely on browser-supplied `Origin` or User-Agent as a credential. Update the app settings label/help and README only if the chosen flow changes user setup.

**Acceptance criteria:**
- [ ] Protected routes enforce the chosen policy before FAA-backed requests are made.
- [ ] Limits and failure responses are explicit and tested.
- [ ] UI/docs accurately describe the access mechanism and do not call a URL suffix a password unless it is part of a real authentication scheme.

**Verification:** Run Worker tests and all existing tests; validate deployment steps against the selected Cloudflare configuration before release.

**Dependencies:** Tasks 2–3.

**Files likely touched:** `cloudflare-worker.js`, `app.js`, `index.html`, `README.md`, and possibly a Cloudflare config file if one is introduced.

**Estimated scope:** Medium; split further if authentication and deployment configuration require separate changes.

### Checkpoint: Phase 2

- [ ] Worker route behavior is covered locally.
- [ ] Access controls match the documented threat model.
- [ ] No external service credentials are present in client code or test fixtures.

### Phase 3: Behavior-preserving simplification

#### Task 5: Simplify saved-state normalization and persistence responsibilities

**Description:** Replace the dense TAF cache nested ternary in `loadState` with a named normalization step. Separate `saveState` serialization from syncing the three form fields so persistence calls do not unexpectedly mutate the UI.

**Acceptance criteria:**
- [ ] Existing saved data, legacy `swedenBuiltinOnly`, cache restoration, unavailable-TAF expiry, and invalid-data fallback behavior remain unchanged.
- [ ] Saving state and updating form fields have explicit, separately named responsibilities.
- [ ] No new generic storage abstraction is introduced.

**Verification:** Add focused tests for valid, malformed, legacy, and unavailable TAF state; run existing tests and the approved syntax/diff check.

**Dependencies:** Task 1.

**Files likely touched:** `app.js`, focused state tests (new or existing test file).

**Estimated scope:** Small.

#### Task 6: Extract TAF window assessment behind a small interface

**Description:** Move the pure time-window parsing/assessment cluster (TAF interval resolution, slices, and alternate minima evaluation) out of `app.js` into a focused module. Keep DOM rendering and app state in the caller; pass the time window explicitly.

**Acceptance criteria:**
- [ ] Callers can assess a TAF using report text plus an explicit window without reading global app state.
- [ ] UTC/month-boundary, FM/BECMG/TEMPO/PROB, coverage, and minima behavior is preserved.
- [ ] Tests assert observable assessment results through the module interface.
- [ ] Script loading works both in the PWA and the existing Node test environment without a new runtime dependency.

**Verification:** Add focused TAF assessment tests including month/year rollover and unsupported/unassessable inputs; run existing tests and syntax/diff checks.

**Dependencies:** Task 1.

**Files likely touched:** `app.js`, `index.html`, a new `taf-assessment.js` (or equivalent), and one focused test file.

**Estimated scope:** Medium.

#### Task 7: Split card rendering from card interaction wiring

**Description:** Keep `renderCards` responsible for choosing and rendering the visible card set, then move event binding into named helpers for common card actions, nearby mode, touch controls, and drag/drop. Avoid adding event delegation unless it makes the existing behavior simpler and prevents listener accumulation.

**Acceptance criteria:**
- [ ] `renderCards` reads as a short top-level render flow.
- [ ] Nearby and normal-card behavior stay distinct without duplicated wind-toggle logic.
- [ ] Touch long-press suppression, drag reorder, selection, and add-nearby actions remain behaviorally identical.
- [ ] Event listeners do not accumulate across repeated renders.

**Verification:** Extend the existing interaction tests or add focused DOM-stub tests for repeated renders, nearby actions, touch long-press, and drag/drop; run the full suite.

**Dependencies:** Task 1; independent of Task 6.

**Files likely touched:** `app.js`, one or more focused test files.

**Estimated scope:** Medium.

#### Task 8: Simplify weather-batch orchestration

**Description:** Refactor `fetchFreshWeatherBatchNow` into named steps for cache selection, source attempts, response validation, freshness checks, and final per-airport results. Preserve current queueing, batching, source fallback, cache and error semantics.

**Acceptance criteria:**
- [ ] The outer function reads as orchestration, not a nested implementation of every source/result rule.
- [ ] Source fallback and per-airport failures remain isolated.
- [ ] No port/adapter or strategy abstraction is added unless a second real adapter is already present.

**Verification:** Keep or add behavior tests for partial source errors, stale responses, older reports, no-current-TAF, and batch fallback; run all existing tests.

**Dependencies:** Task 1; may proceed after Task 5, but keep this separate from Task 6 and Task 7 changes.

**Files likely touched:** `app.js`, `tests/weather-refresh.test.cjs` or a focused weather test file.

**Estimated scope:** Medium.

### Checkpoint: Phase 3

- [ ] Each refactor has behavior-focused regression coverage.
- [ ] `app.js` has materially less mixed responsibility and nesting; complexity was not merely moved into pass-through wrappers.
- [ ] All tests pass; `node --check app.js && git --no-pager diff --check` passes.
- [ ] No unrelated visual or feature changes are included.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Worker security choice is incompatible with a static PWA | High | Decide access model before changing routes; document user setup and deployment requirements. |
| TAF extraction changes date rollover or probability-group semantics | High | Extract only the pure cluster, pass time inputs explicitly, and add edge-case tests before moving callers. |
| Refactor merely relocates complexity | Medium | Require short interfaces and named behavior; reject pass-through wrappers and abstractions with one implementation. |
| Node VM tests depend on global script behavior | Medium | Prefer direct module-interface tests for extracted logic; keep integration tests for real app flows. |
| Existing repository changes are present during implementation | Medium | Check `git status` before each implementation slice and keep unrelated user changes untouched. |

## Open Questions

- Which Worker access model is intended: private Cloudflare Access, another authenticated flow, or public endpoints with rate limiting/abuse controls?
- Are Worker deployment settings managed outside this repository (Cloudflare dashboard), or should a deployment/config file be added?
- Should the settings field remain labeled “Password” if the current value is only a Worker URL suffix?

## Verification Notes

`.vscode/settings.json` auto-approves the exact command `node --check app.js && git --no-pager diff --check`. It does not configure a build command. Tests use Node's built-in test runner and can be run directly; confirm the exact invocation during Task 1.
