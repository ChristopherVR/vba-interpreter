# Running macros

## createInterpreter

```text
createInterpreter(options: VbaProgramOptions): VbaProgram
```

`createInterpreter` binds the whole project once and returns a `VbaProgram`. Nothing runs until
you call `run` or `fireEvent`. The options:

| Option            | What it is                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| `modules`         | The project's modules: `{ name, kind, source }`, `kind` being `standard`, `class`, `document` or `form`.     |
| `globals`         | Host objects by name, readable from every module (`Application`, `ThisWorkbook`).                            |
| `globalObject`    | A host object whose members resolve as unqualified names (`Range("A1")`, `Cells`).                           |
| `documentObjects` | Document module name to the host object it extends (`ThisWorkbook` to the workbook).                         |
| `session`         | UI, `Debug.Print` sink, locale, clock, environment variables, project name. See [Session and UI](./session). |
| `limits`          | Step, time, call depth and allocation limits. See [Limits](./security).                                      |
| `constants`       | `#Const` values for conditional compilation, merged over the defaults.                                       |
| `signal`          | An `AbortSignal` that cancels every run of the program.                                                      |

The [host object guide](./host-objects) explains `globals`, `globalObject` and `documentObjects`
in detail.

## run

`run(name, args?)` runs a Sub, Function or Property Get by `Module.Name` or by a name that is
unique among the standard and document modules. Arguments are runtime values (see
[Values](./values)) and are passed ByVal. A Function's result comes back in `value`.
`procedures()` lists every procedure of every module with what the Macros dialog needs.

::: code-group
<<< @/examples/run-function.ts [run-function.ts]
<<< @/examples/run-function.output.txt [output]
:::

Runs are serialized: VBA runs one macro at a time, so a second `run` that starts while one is in
progress waits for it. Do not await `run` or `fireEvent` from inside a host member that the
running macro called: it would wait for itself until the time limit stops it.

## Results and errors

`run` never throws for anything the macro does. It resolves to a `VbaRunResult`:

| Field     | Meaning                                                                    |
| --------- | -------------------------------------------------------------------------- |
| `ok`      | False when the run ended with an unhandled error, a limit or a cancel.     |
| `value`   | A Function's or Property Get's result.                                     |
| `error`   | `{ number, description, source, module, line }` of the unhandled error.    |
| `aborted` | `limit`, `cancel`, `end` or `stop` when the run stopped early (see below). |
| `steps`   | Statements executed, for diagnostics and benchmarks.                       |

::: code-group
<<< @/examples/run-errors.ts [run-errors.ts]
<<< @/examples/run-errors.output.txt [output]
:::

- A run-time error the macro does not handle ends the run with its VBA number and message and
  the module and line of the statement that raised it.
- Errors handled with `On Error` stay inside the program, as in VBA.
- Compile errors are in `program.diagnostics` as soon as the program is created, in the VBA
  editor's wording. While any module has a compile error, `run` and `fireEvent` return it as
  `error` (number 0, description `Compile error: ...`) without running anything. Warnings, such
  as a `Declare` statement, do not block running.
- An unknown or ambiguous procedure name fails with error 35 without running anything.

## Module state, End and Stop

Module-level variables keep their values from one run to the next, as they do in an open
workbook. `End` stops the program and resets every module variable; `Stop` halts the run (there
is no debugger to break into) and keeps state. Both count as `ok`, with `aborted` saying which.
`dispose()` drops module state; every later call fails with error 51.

::: code-group
<<< @/examples/module-state.ts [module-state.ts]
<<< @/examples/module-state.output.txt [output]
:::

## Events

`fireEvent(objectName, event, args)` runs a document module's event handler: for the module
`ThisWorkbook` whose host object's `typeName()` is `Workbook`, `fireEvent('ThisWorkbook', 'Open',
[])` runs `Workbook_Open`. `args` are references (`Ref`), so a handler can answer through them,
as `Cancel = True` does. A missing handler is not an error.

::: code-group
<<< @/examples/fire-event.ts [fire-event.ts]
<<< @/examples/fire-event.output.txt [output]
:::

Events of other objects reach `WithEvents` variables through the object's `connect` method; see
[Events](./host-objects#events).
