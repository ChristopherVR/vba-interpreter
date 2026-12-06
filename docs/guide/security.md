# Limits, cancellation and security

Macros in documents are untrusted code. This page describes what the library guarantees when it
runs them, what it leaves to the host, and how to configure it.

## The threat model

The library assumes the VBA source, and every value it computes, is hostile. A macro may try to:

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
- **Typed failures.** A run never throws: it resolves to a result with `ok: false`. VBA errors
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

| Limit                | What it bounds                                             | Over the limit                                                   |
| -------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------- |
| `maxSteps`           | statements and loop iterations of one `run` or `fireEvent` | run aborted: `aborted: 'limit'`                                  |
| `maxMillis`          | wall-clock time of one run, including waits on the host    | run aborted: `aborted: 'limit'`                                  |
| `maxCallDepth`       | nested procedure calls                                     | error 28 (Out of stack space), and the run is aborted as a limit |
| `maxStringLength`    | the longest string, in UTF-16 code units                   | error 14 (Out of string space), trappable as in VBA              |
| `maxArrayElements`   | the elements of one array, all dimensions multiplied       | error 7 (Out of memory), trappable                               |
| `maxArrayRank`       | the dimensions of one array (VBA allows 60)                | error 9 (Subscript out of range), trappable                      |
| `maxCollectionItems` | the items of one `Collection`                              | error 7 (Out of memory), trappable                               |
| `maxIterations`      | the work of one search (`Like` matching, `Rate`, `IRR`)    | run aborted as a limit                                           |

The parser has its own limits (source length, tokens, nesting depth, line continuations,
diagnostics), described in [Parsing](./parsing#limits). Steps are counted cheaply: the clock and
the abort signal are checked every 2048 steps, so the time limit may be passed by a fraction of a
millisecond.

::: code-group
<<< @/examples/limits.ts [limits.ts]
<<< @/examples/limits.output.txt [output]
:::

## What happens on abort

A limit or a cancel is not a VBA error: `On Error` cannot catch it, so a macro cannot keep itself
alive with `On Error Resume Next`. The run stops at once and `run` resolves to
`{ ok: false, aborted: 'limit' | 'cancel', error: { number: 51, description } }`, the description
naming the limit. Module variables keep whatever values they had; call `dispose()` to drop them.
Allocation limits are different: they raise the ordinary VBA error (7 or 14), which a macro may
handle, as it could in Office when memory runs out.

## Cancellation

`options.signal` takes an `AbortSignal`; aborting it cancels the run in progress and every later
run of the program. The interpreter checks the signal every 2048 steps, on every procedure call
and whenever it waits for
the host (an asynchronous member, a dialog, `DoEvents`).

The interpreter runs on the caller's thread. While a macro computes without waiting for anything,
the JavaScript event loop does not turn, so a timer or a click handler that would abort the
signal cannot run until a limit stops the macro. On the main thread of a page, keep `maxMillis`
short, or better, run untrusted macros in a Worker.

## Running in a Worker

A Worker gives the strongest guarantee: the page stays responsive whatever the macro does, and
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
