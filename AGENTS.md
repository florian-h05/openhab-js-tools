# AGENTS.md

Guidance for AI agents and contributors working in this repository.

## What this project is

`@hotzware/openhab-tools`: utilities for the openHAB JavaScript Scripting add-on (file-based scripts).
It is CommonJS, uses the `openhab` runtime module (provided by the add-on, a devDependency here only for types and tests), and is published to npm by a GitHub action on version tags.

## Repository layout

- `src/constants.js`: `LOGGER_PREFIX` and `RULE_TAG`, used by every rule and logger.
- `src/utils.js`: internal helpers, not exported publicly (for example `getBaseName`).
- `types/`: TypeScript declarations generated from JSDoc by `npm run types`. Committed. `types/constants.d.ts*` and `types/utils.d.ts*` are git-ignored on purpose.
- `test/`: Jest specs (`*.spec.js`). `test/__mocks__/openhab.js` is a shared mock, but several specs inline their own `jest.mock('openhab', factory)`.
- `build/`: tsconfig, webpack, and JSDoc configuration.
- `docs/`: generated JSDoc site, git-ignored.

## Commands

| Command                                        | What it does                                                             |
|------------------------------------------------|--------------------------------------------------------------------------|
| `npm test`                                     | Runs `npm run lint` (`eslint src`) as `pretest`, then Jest.              |
| `npm run lint`                                 | ESLint on `src` only.                                                    |
| `npx jest --config jest.config.js <path>`      | Runs a single spec, for example `test/rulesx/alarmClock`.                |
| `npm run types`                                | Regenerates `types/` from JSDoc.                                         |
| `npm run types:test`                           | Type-checks against the test tsconfig.                                   |
| `npm run docs`                                 | Regenerates `docs/` (git-ignored).                                       |
| `npm run build`                                | Full local build: test, webpack, types, types:test, docs. CI runs this.  |

Before pushing, run `npm run build`. 
CI (`.github/workflows/build.yaml`) runs the build and fails if any tracked file changed, so regenerated `types/` must be committed.

## Code conventions

- Style: `eslint-config-standard` with semicolons required. `func-style` is `declaration`, arrow functions are allowed.
- Private helpers are prefixed with `_` or are module-private, and carry a JSDoc block with `@private`.
- Public functions have JSDoc with `@memberof <namespace>` and typed `@param`s. The types are generated from these comments, so keep them accurate.
- Rule IDs are lower-case and hyphenated. Rules get `tags: [constants.RULE_TAG, <function name>]`.
- Bad configuration throws `TypeError`, as `itemutils/expire.js` does.
- Default labels are German.

## Logging conventions

- Each module creates one logger: `const logger = log(`${constants.LOGGER_PREFIX}.<namespace>.<module>`);`, for example `...rulesx.alarmClock`.
- Use placeholders, not template strings: `logger.debug('[_restoreStates] {} posting {}', name, value);`
- Every message starts with the function that logs it, in square brackets: `[functionName] …`. Nested callbacks use `[outer::inner]`, for example `[_createAlarmRule::execute]`.
- Levels: `debug` for tracing and state details, `info` for normal actions such as firing an alarm, `warn` for failures that are handled.
- Debug output only appears if the category's level is set. To enable it in openHAB, run `log:set DEBUG org.openhab.automation.js.hotzware_openhab_tools.<namespace>.<module>`. The default level is INFO.
- Do not use `console.log` in library code. It does not carry the logger category, which makes the output hard to filter.

## openHAB pitfalls

- **Rule event fields depend on the trigger.** Which fields an event carries depends on the trigger type. Check `event.triggerType` and the trigger's documentation in the openhab-js types before reading a field. Do not infer the trigger from whether a field is present.
- **`postUpdate` is asynchronous.** Reading an Item's state right after `postUpdate` can return the old value. Decide the value first, post it once, and do not read it back to make decisions.
- **State strings.** Item states use formats that differ from common ISO strings, for example offsets without a colon. Parse them with the library's own helpers, and do not assume a format. `NULL` and `UNDEF` mean no state.
- **Lifecycle of script-created Items.** Items created by a file-based script share its lifecycle and are removed when the script is unloaded, unless `persist` is set to `true` for the call.

## Testing pitfalls

- Jest 29's `jest.restoreAllMocks()` resets the implementation of `jest.fn()` mocks created in a `jest.mock` factory. Restore spies with `spy.mockRestore()` instead.
- Variables referenced inside a `jest.mock` factory must be defined in the factory or prefixed with `mock`.
- `clearMocks: true` is set in `jest.config.js`, so call history resets between tests. Implementations do not.
- The `openhab` mock must provide every member the code under test uses. A missing member can fail the whole suite at load time, not just one test.
- Mocks should reproduce the real formats of values, such as Item state strings. A mock with a simplified format can hide bugs that only appear at runtime.
- Stub `console.log` and `console.info` in specs that exercise logging paths. Otherwise the output is noisy.

## Build and generated files

- `npm run types` does not delete declarations for removed source files. Delete those `.d.ts` files by hand.
- Do not hand-edit `types/`, `docs/`, or `dist/`. Regenerate them.
- Keep the JSDoc accurate. The published typings come from it.

## Git and PR conventions

- Ask before committing or pushing. The user reviews changes before they are committed.
- Commit messages: imperative subject line, optional body explaining the why. Mark breaking changes with a `BREAKING CHANGE:` footer.
- Use the `breaking change` label on PRs that change public API. The label exists in this repository.
- PR bodies use Summary, Breaking changes, and Test plan sections. Write the body to a file and use `gh pr create --body-file` or `gh pr edit --body-file`. Passing it inline with escaped backticks leaves literal backslashes in the rendered description.
- Keep the working tree clean of generated noise. Revert `types/*.map` churn if it does not match the source change.
