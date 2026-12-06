# The executor contract

This page is for people writing another way to run VBA (a compiler, a debugger) or wrapping the
interpreter. An **executor** is anything that takes a VBA project and runs its procedures; the
contract is the set of types every executor implements, so a host can swap one for another.

`vba-interpreter/exec` defines what it means to run a VBA project, as types and defaults only:

```text
type CompileVba = (options: VbaProgramOptions) => VbaProgram
```

The interpreter's `createInterpreter` is a `CompileVba`. So is a compiler from VBA to JavaScript
built on the same `lang`, `semantic` and `runtime` subpaths. A host codes against the contract,
never against one executor, and can choose or swap executors without changing its object model,
UI or trust logic.

| Type                   | Role                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------- |
| `VbaSourceModule`      | One module as source text: `name`, `kind`, `source`.                                    |
| `VbaProgramOptions`    | Modules, host objects, session, limits, `#Const` values and the cancel sources.         |
| `VbaSessionOptions`    | UI, debug sink, locale, clock, environment variables, project name.                     |
| `VbaExecLimits`        | The runtime's allocation limits plus `maxSteps` and `maxMillis`; `DEFAULT_EXEC_LIMITS`. |
| `VbaProgram`           | `diagnostics`, `isRunning`, `procedures()`, `run`, `fireEvent`, `reset`, `dispose`.     |
| `VbaProcedure`         | A procedure as the Macros dialog sees it, with its module and whether it can run.       |
| `VbaRunResult`         | `status`, `ok`, `value`, `error`, `message`, `steps`.                                   |
| `VbaRunError`          | `number`, `description`, `source`, where it was raised, and the `stack`.                |
| `VbaCallbackError`     | What a host gets when its call into a program object fails outside a run.               |
| `VbaProgramDiagnostic` | A parse or compile diagnostic with its module.                                          |

## What an executor must do

An executor is conforming when it:

- binds with `bindProgram` from `vba-interpreter/semantic`, so names, calls and compile errors
  are decided the same way;
- computes values only with `vba-interpreter/runtime`, so conversions, operators and the library
  agree to the bit;
- talks to host objects only through the `VbaObject` protocol, awaiting members that answer with
  a Promise;
- enforces every limit and cancel source, and never lets a JavaScript exception escape `run`;
- serializes runs, keeps module state between them, resets it on `End` and `reset()` and drops
  it on `dispose`;
- passes the [conformance corpus](./conformance).

## Wrapping an executor

Because the contract is small, cross-cutting concerns (auditing, metrics, a trust check before
the first run) can wrap any executor:

::: code-group
<<< @/examples/custom-executor.ts [custom-executor.ts]
<<< @/examples/custom-executor.output.txt [output]
:::

## Shared pieces

`vba-interpreter/exec` also exports what both executors use, so they agree on the edges:

- `LimitGuard` counts steps, watches the clock and reads the cancel sources for one run.
- `outcomeOf`, `completed`, `compileFailure` and `notRun` turn the way a run ended into a
  `VbaRunResult`, and `isTrappable` says what `On Error` may catch.
- `CompileGate` decides which procedures a compile error blocks, so both executors refuse the
  same ones.
- `normalizeDocumentObjects` looks up `globals` and `documentObjects` by case-insensitive name.
- `MAX_STACK_FRAMES` caps the `stack` of a `VbaRunError`.
- `refsOf` makes the references `fireEvent` takes.

The [API reference](../api/exec/) documents each one.

## Next

[The conformance corpus](./conformance) is how an executor shows that it behaves like Excel.
