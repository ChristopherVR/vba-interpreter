# Keep untrusted macros safe

Macros arrive inside documents from strangers. This page shows how to check a document's macros
before running them, what the library guarantees when it does run them, and the few things your
application must still do.

## Before you run anything

Office asks the user before it enables macros. Your application should too, and it can show them
what they would be agreeing to. This report lists the procedures that would run by themselves
when the workbook opens, and the calls that reach outside a document:

::: code-group
<<< @/examples/inspect-document.ts [inspect-document.ts]
<<< @/examples/inspect-document.output.txt [output]
:::

Nothing here runs the code: it only reads it. [Parsing and inspecting](./parsing#macros-and-code-that-runs-without-a-click)
has the rules for each host. If the user agrees, create the program and call `fireEvent` for
`Workbook_Open` yourself; nothing runs on its own.

::: tip
`Shell` and `Kill` would be refused anyway (see [What is refused](#what-is-refused)), but a user
deciding whether to trust a file deserves to know a macro tries.
:::

## The threat model

A **sandbox** is a place where code runs with only the access you hand it. The library assumes the VBA source, and every value it computes, is hostile. A macro may try to:

- run forever, recurse without end, or build huge strings, arrays and collections;
- reach outside the sandbox: the file system, the registry, other programs, the network, DLLs or
  COM servers;
- confuse the host by throwing unexpected exceptions, or by hanging a host call;
- exploit the parser with deeply nested or enormous input.

What the library guarantees:

- **No code generation.** There is no `eval`, no `new Function` and no dynamic `import` of macro
  content anywhere in the library. Source is parsed into a tree and executed by the interpreter.
- **No ambient authority.** Library code never touches the network, the file system, the
  environment, the clipboard or the machine's locale. A macro can only reach what the host passes
  in: host objects, the session's UI, clock and environment variables.
- **Bounded work.** Every run is bounded in steps, wall-clock time, call depth and allocation, and
  the parser in source length, tokens and nesting. Every limit has a safe default.
- **Typed failures.** A run never throws: it resolves to a result whose `status` says what
  stopped it. VBA errors
  keep their VBA numbers; JavaScript errors raised inside the runtime become error 51 (Internal
  error) and a JavaScript stack overflow error 28, so a macro's `On Error` sees what VBA would.
- **Honest refusals.** Features that would leave the sandbox raise the error a VBA user
  recognises, with a message naming what was refused (see [below](#what-is-refused)).

What the host must still do:

- Decide whether a document's macros run at all. Use `listProcedures` to warn about code that
  runs without a click ([Parsing](./parsing#macros-and-code-that-runs-without-a-click)) and ask
  the user before firing `Workbook_Open` or `Auto_Open`.
- Keep its object model honest: a host object is code you wrote, running with your privileges.
  Validate arguments, bound what one call may do, and never expose a member that runs arbitrary
  script, opens URLs or reads files on the macro's behalf.
- Run untrusted macros off the main thread when a hang matters (see
  [Running in a Worker](#running-in-a-worker)).

## Every limit

Pass `limits` to `createInterpreter`; anything not given takes the default. The defaults are
printed by the example below.

| Limit                | What it bounds                                             | Over the limit                                      |
| -------------------- | ---------------------------------------------------------- | --------------------------------------------------- |
| `maxSteps`           | statements and loop iterations of one `run` or `fireEvent` | the run stops with status `limit`                   |
| `maxMillis`          | wall-clock time of one run, including waits on the host    | the run stops with status `limit`                   |
| `maxCallDepth`       | nested procedure calls                                     | error 28 (Out of stack space)                       |
| `maxStringLength`    | the longest string, in UTF-16 code units                   | error 14 (Out of string space), trappable as in VBA |
| `maxArrayElements`   | the elements of one array, all dimensions multiplied       | error 7 (Out of memory), trappable                  |
| `maxArrayRank`       | the dimensions of one array (VBA allows 60)                | error 9 (Subscript out of range), trappable         |
| `maxCollectionItems` | the items of one `Collection`                              | error 7 (Out of memory), trappable                  |
| `maxIterations`      | the work of one search (`Like` matching, `Rate`, `IRR`)    | the run stops with status `limit`                   |

The parser has its own limits (source length, tokens, nesting depth, line continuations,
diagnostics), described in [Parsing](./parsing#limits). Steps are counted cheaply. The clock and
the cancel sources are read every few milliseconds and after every large operation (a long string
join, a big array), so a run overshoots its time limit by about one operation at most.

::: code-group
<<< @/examples/limits.ts [limits.ts]
<<< @/examples/limits.output.txt [output]
:::

## What happens when a limit is hit

::: info A limit is not a VBA error
`On Error` cannot catch a step limit, a time limit or a cancel, so a macro cannot keep itself
alive with `On Error Resume Next`.
:::

The run stops at once and `run` resolves to `{ status: 'limit' | 'cancel', ok: false, message }`,
the message naming what ran out. Module variables keep whatever values they had; call
`reset()` (the VBA editor's Reset button) or `dispose()` to drop them.

Allocation limits are different: they raise the ordinary VBA error (7 or 14), which a macro may
handle, as it could in Office when memory runs out.

::: warning There is no total memory budget
The size limits apply to one value at a time: one string, one array, one collection. Many values
each under the limits can still use a lot of memory together. When that matters, run untrusted
macros in a [Worker](#running-in-a-worker) you can terminate.
:::

## Cancelling a run

There are three ways to stop a macro from outside, from the gentlest to the strongest:

1. **`signal`**: an `AbortSignal`, for a Stop button. Aborting it cancels the run in progress
   and every later run. The interpreter reads it at its regular checks and whenever it waits
   for your objects.
2. **`isCancelled`**: a function the interpreter calls at every check, synchronously. It suits a
   controller on another thread: `() => Atomics.load(flags, 0) !== 0` on shared memory.
3. **`worker.terminate()`**: when the program runs in a Worker, the page can end the Worker. This
   works whatever the macro does.

The interpreter runs on the caller's thread. A macro that computes without waiting still yields
to the event loop every `yieldMillis` (100 by default) so timers and clicks on the same thread
get a turn; that is how the timer in the limits example above aborts a loop that never waits.
Set `yieldMillis: 0` to never yield.

::: warning On the main thread of a page
Yielding keeps a page responsive between checks, but a single slow operation of your own object
model still blocks it. Run untrusted macros in a Worker when a hang matters.
:::

## Running in a Worker

A **Web Worker** is a background thread of a web page. A Worker gives the strongest guarantee: the page stays responsive whatever the macro does, and
`worker.terminate()` stops even a loop that never yields. Only plain data crosses the boundary,
so the Worker owns the program and posts back printed lines and the outcome.

The Worker's side of the protocol, tested here by calling it directly:

::: code-group
<<< @/examples/lib/worker-protocol.ts [lib/worker-protocol.ts]
<<< @/examples/worker-protocol.ts [worker-protocol.ts]
<<< @/examples/worker-protocol.output.txt [output]
:::

The Worker script and the page side:

::: code-group
<<< @/examples/typecheck-only/vba-worker.ts [vba-worker.ts]
<<< @/examples/typecheck-only/run-in-worker.ts [run-in-worker.ts]
:::

The [playground](../playground) is built this way: its Worker owns the program, asks the page to
show `MsgBox` and `InputBox`, and its Stop button terminates the Worker.

When the object model lives on the page (a document open in an editor), give the Worker host
objects whose members post a request to the page and return a Promise for the answer, and mark
them `async: true` ([Asynchronous members](./host-objects#asynchronous-members)).

## What is refused

| Feature                                                                                                           | Error                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Calling a `Declare`d DLL procedure                                                                                | 445, "Calling the DLL procedure X (Declare) is not supported in this environment"; the `Declare` itself is a load warning |
| `CreateObject`, `GetObject`                                                                                       | 429, "ActiveX component can't create object"                                                                              |
| `Shell`, `SendKeys`, `AppActivate`                                                                                | 445, "... is not supported in this environment"                                                                           |
| File I/O: `Open`, `Close`, `Print #`, `Input #`, `Get`, `Put`, `Dir`, `Kill`, `FileCopy`, `MkDir`, `FileLen`, ... | 445, naming the statement or function                                                                                     |
| Registry settings: `GetSetting`, `SaveSetting`, `DeleteSetting`, `GetAllSettings`                                 | 445                                                                                                                       |
| `MsgBox`, `InputBox` without a `session.ui`                                                                       | 445                                                                                                                       |

A host that wants a macro to reach one of these (say, reading a file the user picked) exposes
its own object for it instead, with its own checks.

::: code-group
<<< @/examples/refused.ts [refused.ts]
<<< @/examples/refused.output.txt [output]
:::

## Next

That completes the path. The reference topics start with
[Parsing and inspecting](./parsing); the [glossary](./glossary) explains the terms used here.
