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

A host member that awaits something first and then calls `run` or `fireEvent` takes
`program.reentry()` before its first `await`, or runs on a platform that recognises the call, as
`nodePlatform` does: see
[Calling back after an await](./host-objects#calling-back-after-an-await).

## Results and errors

`run` never throws for anything the macro does. It resolves to a `VbaRunResult`:

| Field     | Meaning                                                                                   |
| --------- | ----------------------------------------------------------------------------------------- |
| `status`  | How the run ended (the table below).                                                      |
| `ok`      | True for `completed`, `end` and `stop`.                                                   |
| `value`   | A Function's or Property Get's result.                                                    |
| `error`   | For `compile` and `runtime`: number, description, source, module, procedure, line, stack. |
| `message` | For `limit` and `cancel`: what ran out, or who cancelled.                                 |
| `steps`   | Step attempts, including a final check that prevents execution.                           |

| `status`    | The run ended because                                                          |
| ----------- | ------------------------------------------------------------------------------ |
| `completed` | the procedure returned.                                                        |
| `end`       | an `End` statement ran; every module variable is reset.                        |
| `stop`      | a `Stop` statement halted the run or the debugger requested a stop.            |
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

The interpreter checks its budget before executing an instruction. With a step budget
of 11, a run that attempts a twelfth step reports `steps: 12`. That last instruction
never executes. One source statement can compile to several instructions.

## Module state, End and Stop

Module-level variables keep their values from one run to the next, as they do in an open
workbook. `End` stops the program and resets every module variable. By default, `Stop`
halts the run and keeps state. Both count as `ok`, and `status` says which.
`reset()` does what the VBA editor's Reset button does: module variables back to their initial
values, `WithEvents` disconnected. `dispose()` resets and releases the program (a run in progress ends with
status `cancel` first, and what was queued behind it fails with error 51); every later
call fails with error 51.

::: code-group
<<< @/examples/module-state.ts [module-state.ts]
<<< @/examples/module-state.output.txt [output]
:::

## Interactive debugging

The interpreter can pause at executable statements when a trusted host supplies
`debugger` to `createInterpreter`. Enable it only after confirming that the user
may inspect the project. A source-only interpreter has no way to check a document's
protection settings. Keep debugging disabled for locked projects. Treat snapshots
as sensitive data and keep them inside the authorized session.

::: code-group
<<< @/examples/debugger.ts [debugger.ts]
<<< @/examples/debugger.output.txt [output]
:::

The returned program advertises `supportsDebugger: true`. Set `breakOnEntry` for
the first executable statement in each run. A host can also request a pause by
returning true once from the synchronous `shouldPause()` callback. Breakpoints use
case-insensitive module names and 1-based physical source lines. Static breakpoints are copied
when the program is created, with at most 1,024 entries and 128 UTF-16 units per
module name. A line breakpoint fires on entry to the line and on a backwards jump
within it. Stepping visits individual statements separated by colons. Labels,
declarations and compiler-generated jumps have no separate step.

To change breakpoints while keeping module state, supply a synchronous `settings()`
callback. The interpreter calls it once as each independent run, event or object
callback starts. Nested procedures and notifications share that selection.
Return a `DebugRunSettings` object to override `breakOnEntry` or `breakpoints`.
Omitted fields inherit the static settings. An empty array clears breakpoints.
Returning `undefined` disables all debugging for that run, including pauses on
`Stop` and `Debug.Assert`. Dynamic breakpoint lists have the same limits as
static ones and are copied before execution begins.

`onPause` receives the reason (`entry`, `breakpoint`, `pause`, `step`, `stop` or
`assert`) and a read-only `stack`, innermost frame first. Each frame identifies
the module, procedure, line and column. Its `locals` contain primitive copies of
scalar parameters, function results, local and Static variables. The interpreter
skips objects, arrays, records and external references. Taking the snapshot never evaluates
a VBA expression or calls a property getter. Each local has a name, its numeric
`vt` type and a `value`. Dates use serial numbers, Empty and Null use null, and
Currency, Decimal and LongLong use exact decimal text. An odd-length binary
string can have a `tailByte`. The snapshot includes at most 32 frames, examines
32 slots per frame and limits names to 128 and strings to 256 UTF-16 units.
`stackTruncated`, `localsTruncated` and `truncated` on strings flag those limits.

#### Watching and editing

`onPause` also receives an `inspector`, valid until you answer the pause (a `synchronous` pause has
none). `frame` is an index into `stack`, 0 by default.

- `variables(frame?)` lists the frame's variables, with the members of arrays, records and
  instances to a bounded depth.
- `evaluate(expression, frame?)` runs a VBA expression in the frame, as the Immediate window does. It
  may call the program's procedures, which can have side effects.
- `assign(statement, frame?)` runs an assignment such as `n = 5` or `Set c = Nothing`.

Each answers `{ ok: true, result }` or `{ ok: false, number?, message }`, never a rejection, and
counts against the run's limits. An expression has at most 1,024 characters, a pause at most 1,024
requests and a value at most 100 listed members. Names must be declared: looking at a name never
creates a variable.

Return a command directly or resolve a Promise when the user chooses one.

| Command    | Effect                                                                    |
| ---------- | ------------------------------------------------------------------------- |
| `continue` | Resume until the next pause or the end of the run.                        |
| `stepInto` | Pause before the next statement, including a call into another procedure. |
| `stepOver` | Pause at the next statement at this depth or a shallower one.             |
| `stepOut`  | Pause at the next statement in a caller.                                  |
| `stop`     | End the run with status `stop`, preserving module state.                  |

Breakpoints and explicit pauses still apply while stepping. A `Stop` statement
pauses before falling through. A false `Debug.Assert` pauses after notifying the
ordinary debug sink, without evaluating the argument again.

Some storage reads, including automatic creation of an `As New` array element,
and runtime reads of default properties require synchronous results. A pause
marked `synchronous` needs an immediate command. Asynchronous hosts should set
`deferSynchronous: true`. The first such pause is then delivered at a safe point
in the caller, after synchronous work. `deferredFrom` gives the original location.
The snapshot shows the live caller and completed effects cannot be undone.

Pauses count against the run's time limit. Cancellation and disposal release
an outstanding pause, and late replies have no effect. A failed callback or
invalid command ends the run with error 51 outside `On Error`. Keep callbacks
short and pass control back with a Promise for interactive waits. A callback
that blocks the JavaScript thread also blocks timers. Avoid waiting on another
run of the same program inside a debugger callback as that run queues behind
the paused one.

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
