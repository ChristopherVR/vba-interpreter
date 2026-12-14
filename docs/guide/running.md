# Running macros

This page covers everything about running code once you have it: how to start a macro, what
comes back, how errors and module variables behave, and how to raise events.

## createInterpreter

```text
createInterpreter(options: VbaProgramOptions): VbaProgram
```

`createInterpreter` binds the whole project once and returns a `VbaProgram`. Nothing runs until
you call `run` or `fireEvent`. The options:

| Option            | What it is                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `modules`         | The project's modules: `{ name, kind, source }`, `kind` being `standard`, `class`, `document` or `form`. |
| `globals`         | Host objects by name, readable from every module (`Application`, `ThisWorkbook`).                        |
| `globalObject`    | A host object whose members resolve as unqualified names (`Range("A1")`, `Cells`).                       |
| `documentObjects` | Document module name to the host object it extends (`ThisWorkbook` to the workbook).                     |
| `session`         | UI, `Debug.Print` sink, locale, clock, environment variables, project name. See [Dialogs](./session).    |
| `limits`          | Step, time, call depth and allocation limits. See [Limits](./security#every-limit).                      |
| `constants`       | `#Const` values for conditional compilation, merged over the defaults.                                   |
| `signal`          | An `AbortSignal` that cancels every run of the program.                                                  |
| `isCancelled`     | A function read at every check; return true to cancel (for a controller on another thread).              |
| `yieldMillis`     | How long a run may compute before it lets the event loop turn once (default 100, 0 never).               |

The [host object guide](./host-objects) explains `globals`, `globalObject` and `documentObjects`
in detail.

## run

`run(name, args?)` runs a Sub, Function or Property Get by `Module.Name` or by a name that is
unique among the standard and document modules. Arguments are runtime values (see
[Values](./values)) and are passed **ByVal**: the macro gets a copy and cannot change your
variable. A Function's result comes back in `value`.
`procedures()` lists every procedure of every module with what the Macros dialog needs.

::: code-group
<<< @/examples/run-function.ts [run-function.ts]
<<< @/examples/run-function.output.txt [output]
:::

Runs are serialized: VBA runs one macro at a time, so a second `run` that starts while one is in
progress waits for it; `isRunning` tells you whether one is. A call made synchronously from inside
the running macro (a host member that calls `Application.Run`, an event your object raises at
once) runs inside that run instead, as it does in Office.

::: warning
Do not await `run` or `fireEvent` from inside a host member while the macro waits on that
member's Promise: it would wait for itself until the time limit stops it.
:::

## Results and errors

`run` never throws for anything the macro does. It resolves to a `VbaRunResult`:

| Field     | Meaning                                                                                   |
| --------- | ----------------------------------------------------------------------------------------- |
| `status`  | How the run ended (the table below).                                                      |
| `ok`      | True for `completed`, `end` and `stop`.                                                   |
| `value`   | A Function's or Property Get's result.                                                    |
| `error`   | For `compile` and `runtime`: number, description, source, module, procedure, line, stack. |
| `message` | For `limit` and `cancel`: what ran out, or who cancelled.                                 |
| `steps`   | Statements executed, for diagnostics and benchmarks.                                      |

| `status`    | The run ended because                                                          |
| ----------- | ------------------------------------------------------------------------------ |
| `completed` | the procedure returned.                                                        |
| `end`       | an `End` statement ran; every module variable is reset.                        |
| `stop`      | a `Stop` statement ran; there is no debugger, so the run halts.                |
| `compile`   | the procedure cannot run because of a compile error.                           |
| `runtime`   | an error the macro did not handle, including error 28 at the call depth limit. |
| `limit`     | the step or time budget ran out.                                               |
| `cancel`    | the `signal` or `isCancelled` stopped it.                                      |

::: code-group
<<< @/examples/run-errors.ts [run-errors.ts]
<<< @/examples/run-errors.output.txt [output]
:::

- A run-time error the macro does not handle ends the run with its VBA number and message, where
  it was raised, and the `stack` of procedures it passed through, innermost first (at most
  `MAX_STACK_FRAMES`, 64, frames).
- Errors handled with `On Error` stay inside the program, as in VBA.
- Compile errors are in `program.diagnostics` as soon as the program is created, in the VBA
  editor's wording. A procedure whose module has one, or that calls into such a module, cannot
  run: `procedures()` marks it `canRun: false` and `run` returns status `compile`. The rest
  of the project runs normally, as in VBA, which compiles a module when it is first used.
  Warnings, such as a `Declare` statement, never block running.
- An unknown or ambiguous procedure name fails with error 35 without running anything.

## Module state, End and Stop

Module-level variables keep their values from one run to the next, as they do in an open
workbook. `End` stops the program and resets every module variable; `Stop` halts the run (there
is no debugger to break into) and keeps state. Both count as `ok`, and `status` says which.
`reset()` does what the VBA editor's Reset button does: module variables back to their initial
values, `WithEvents` disconnected. `dispose()` resets and releases the program; every later
call fails with error 51.

::: code-group
<<< @/examples/module-state.ts [module-state.ts]
<<< @/examples/module-state.output.txt [output]
:::

## Events

An asynchronous host member can queue notifications for a bound document module.
Pass `takeHostEvents: () => pending.splice(0)` to `createInterpreter`, where
`pending` is a `HostEvent[]` imported from `vba-interpreter/interp`. Append an
entry such as `{ module: 'Sheet1', event: 'Change', args: [target] }` after a
successful host edit. Each argument is a runtime `Value`.

The interpreter consumes the queue after a successful asynchronous statement,
before the next statement. Each handler runs under the current step, time and
call-depth limits. A batch and each argument list are limited to 64 entries
or `maxArrayElements`, whichever is smaller. An unhandled error in the handler
ends the run. Clear pending events on failure or cancellation. For an event
that needs to return an updated argument, use the top-level API below.

For a modal interaction, supply an optional `next` callback on a notification.
It runs after the handler returns, including when no handler exists. Resolve its
Promise with another notification on the same document, or `undefined` to let
the interrupted statement finish. A trusted host can set `prefix` to a control
name so a Click event invokes `SaveButton_Click`. The interpreter charges a step
per wait, enforces the original deadline and permits at most 4,096 such waits
per run. Hosts supporting older versions can check the interpreter's
`supportsHostEventContinuation` flag before offering modal controls.

`fireEvent(objectName, event, args)` runs a document module's event handler: for the module
`ThisWorkbook` whose host object's `typeName()` is `Workbook`, `fireEvent('ThisWorkbook', 'Open',
[])` runs `Workbook_Open`. `args` are references (`Ref`), so a handler can answer through them,
as `Cancel = True` does; `refsOf(values)` makes them. A missing handler is not an error.

::: code-group
<<< @/examples/fire-event.ts [fire-event.ts]
<<< @/examples/fire-event.output.txt [output]
:::

Events of other objects reach `WithEvents` variables through the object's `connect` method; see
[Events](./host-objects#events).

## Next

[Dialogs, output and locale](./session) shows how `MsgBox`, `InputBox` and `Debug.Print` reach
your UI.
