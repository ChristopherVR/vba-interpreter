# The executor contract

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
| `VbaProgramOptions`    | Modules, host objects, session, limits, `#Const` values and the abort signal.           |
| `VbaSessionOptions`    | UI, debug sink, locale, clock, environment variables, project name.                     |
| `VbaExecLimits`        | The runtime's allocation limits plus `maxSteps` and `maxMillis`; `DEFAULT_EXEC_LIMITS`. |
| `VbaProgram`           | `diagnostics`, `procedures()`, `run`, `fireEvent`, `dispose`.                           |
| `VbaProcedure`         | A procedure as the Macros dialog sees it, with its module.                              |
| `VbaRunResult`         | `ok`, `value`, `error`, `aborted`, `steps`.                                             |
| `VbaRunError`          | `number`, `description`, `source`, `module`, `line`.                                    |
| `VbaProgramDiagnostic` | A parse or compile diagnostic with its module.                                          |

## What an executor must do

An executor is conforming when it:

- binds with `bindProgram` from `vba-interpreter/semantic`, so names, calls and compile errors
  are decided the same way;
- computes values only with `vba-interpreter/runtime`, so conversions, operators and the library
  agree to the bit;
- talks to host objects only through the `VbaObject` protocol, awaiting members that answer with
  a Promise;
- enforces every limit and the abort signal, and never lets a JavaScript exception escape `run`;
- serializes runs, keeps module state between them, resets it on `End` and drops it on `dispose`;
- passes the [conformance corpus](./conformance).

## Wrapping an executor

Because the contract is small, cross-cutting concerns (auditing, metrics, a trust check before
the first run) can wrap any executor:

::: code-group
<<< @/examples/custom-executor.ts [custom-executor.ts]
<<< @/examples/custom-executor.output.txt [output]
:::
