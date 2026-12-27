## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues; use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repo; use the root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.

## Code quality

- Follow existing project conventions and architecture.
- Write clear, descriptive names and cohesive modules.
- Aim for functions under 30 lines. Review functions over 50 lines.
- Limit nesting to 2–3 levels where practical. Prefer guard clauses and early returns.
- Prefer 3 or fewer parameters. Group related parameters when appropriate.
- Review files over 300–500 lines for opportunities to separate responsibilities.
- Treat these thresholds as review triggers, not hard limits.
- Keep business rules in the domain layer.
- Prefer simple interfaces, explicit dependencies, and private implementation details.
- Avoid premature abstractions and unnecessary duplication.
- Comment on intent and trade-offs.
- Remove obsolete code when safe.

## Workflow

1. Inspect relevant code, tests, and documentation.
2. Identify requirements and edge cases.
3. Add behavioral tests for changes where practical.
4. Implement the smallest clear solution.
5. Refactor while keeping tests passing.
6. Run relevant tests, formatting, linting, and type checks.
7. Review the diff for correctness, security, and maintainability.
8. Report verification results and remaining risks honestly.

## Debugging

- Reproduce bugs before fixing them.
- Identify the root cause.
- Add a regression test where feasible.
- Verify the fix.

## Maintenance

- Keep changes focused on the task.
- Improve nearby code when it supports the change.
- Automate repeatable quality checks.
- Document significant architectural decisions.
- Keep documentation and domain terminology consistent.

## Skill selection

When Matt Pocock skills are available, use them proportionally to the task.

- Unclear skill selection → `ask-matt`
- Unclear requirements → `grilling` or `grill-with-docs`
- Domain terminology → `domain-modeling`
- Uncertain behavior or UI → `prototype`
- Feature implementation → `tdd`
- Difficult bugs → `diagnosing-bugs`
- Reviewing changes → `code-review`
- Module design → `codebase-design`
- Architectural maintenance → `improve-codebase-architecture`
- Pull requests → `pr`
- Agent documentation → `writing-for-agents`

Read the relevant skill's `SKILL.md` before applying it.
Use only skills installed in the current environment.
Avoid unnecessary ceremony for small changes.