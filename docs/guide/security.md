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
  in: host objects, the session's UI, clock and environment variables, and the capabilities of
  its [platform](#platforms). The core (`vba-interpreter`, `/runtime`, `/exec`, `/interp`)
  imports no Node module and reads no DOM global; only `vba-interpreter/node` and
  `vba-interpreter/browser` do, and nothing in the library imports them (a build check enforces
  both).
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
| `maxNestedElements`  | the elements of arrays and records inside one value        | error 7 (Out of memory), trappable                  |
| `maxArrayRank`       | the dimensions of one array (VBA allows 60)                | error 9 (Subscript out of range), trappable         |
| `maxCollectionItems` | the items of one `Collection`                              | error 7 (Out of memory), trappable                  |
| `maxIterations`      | the work of one search (`Like`, `RegExp`, `Rate`, `IRR`)   | the run stops with status `limit`                   |

The parser has its own limits (source length, tokens, nesting depth, line continuations,
diagnostics), described in [Parsing](./parsing#limits). Steps are counted cheaply. The clock and
the cancel sources are read every few milliseconds and after every large operation (a long string
join, a big array), so a run overshoots its time limit by about one operation at most.

`VBScript.RegExp` runs on the library's own matcher, not on JavaScript's `RegExp`, so a pattern
written to backtrack forever (`(a|a)*b`, `(a|aa)+b`, `(.*a){20}`) cannot hang a run. One search may
take `maxIterations` steps plus 16 for each character of the text; past that the run stops with
status `limit`. The matcher also reads the clock and the cancel sources every few thousand
steps, keeps its backtracking stack within four times `maxArrayElements` (error 7 past it), and
refuses groups nested more than 200 deep (445). Patterns whose matching may differ from
VBScript's are refused with 445 rather than run with JavaScript's meaning (`(a\1)+` is one).
Compiling a pattern takes time and memory in proportion to its length (each distinct class is
built once, however often it repeats) and counts as work; a pattern longer than 262,144 code units
raises 7 (Out of memory). A class of more than 16 ranges is kept as an 8 KiB bitmap, and one
pattern may hold at most 512 distinct ones (4 MiB); one more raises 7 as well.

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
each under the limits can still use a lot of memory together. Open files are the exception: what
they hold in memory together is bounded by the file system's `maxOpenBytes` (64 MiB by default;
opening past it raises 7, writing past it 61). When that matters, run untrusted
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

## Platforms

A [platform](./platforms) grants a program files, environment variables, a clock and extra
`CreateObject` classes. Each is opt-in per program; the default grants none of them.

| Capability | What a macro can do with it                                                      | Default           | Confinement                                                                                                                                                                                  |
| ---------- | -------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Files      | read, and with write access create, change, rename and delete, files and folders | none (445)        | the runtime resolves every path before a platform sees it: one drive, no `..` above the root, no UNC or `\\?\` paths, no device names, no alternate data streams, no trailing dots or spaces |
| `Environ`  | read the variables granted                                                       | none (`""`)       | an allow-list of names (Node), or the map you pass (browser)                                                                                                                                 |
| Clock      | read the time                                                                    | the machine clock | none needed                                                                                                                                                                                  |
| Objects    | call the members of the classes you register                                     | built-ins only    | your class is your code: it runs with your privileges                                                                                                                                        |

Per platform:

- **Sandbox (default).** No files, no environment. The built-in objects are pure computation
  (`Scripting.Dictionary`, `VBScript.RegExp`) or refuse every file operation
  (`Scripting.FileSystemObject`, whose path functions only read text).
- **Browser, in memory.** The files are JavaScript objects; a macro can fill memory up to the
  file system's bounds (64 MiB and 10,000 entries by default, plus 16 MiB per file) and nothing
  more. The page decides what to seed and what to do with what the macro wrote.
- **Browser, OPFS.** A macro can read and change everything under the folder handle you pass,
  which persists for the origin; pass a subfolder, not the OPFS root, and `writable: false` for
  read-only use. The browser's storage quota applies.
- **Node.** A macro can read everything under `root`, and with `write: true` change and delete
  it. Paths are checked twice: by the runtime (above), then name by name on disk without
  following anything. A symbolic link or a Windows junction, dangling or not, and wherever it
  leads (even to another folder under the root), or a special file (a FIFO, a device) anywhere
  on a path makes that path unusable: reading it is error 53, changing it 75, and `Dir` does not
  list it. New files are created with `O_NOFOLLOW` where the system has it. What a program may
  add to the folder is bounded: `maxTotalBytes` (256 MiB) and `maxEntries` (10,000 new files and
  folders) by default, error 61 past them. A file rewritten (each `Close` of an appended log)
  counts only what it grew by, and what the program deletes is given back, though deleting what
  was there before it ran earns it nothing; `NodeFileSystem.resetUsage()` starts counting again
  for a host that reuses one platform for many runs. Pick a root that holds only what the macro
  should see: it never runs as anything but your process. Another process that swaps a folder
  for a link between the check and the write could still race it; do not share a writable root
  with untrusted processes.

File work belongs to the run that started it. Every call to the platform first checks the run:
when it has ended (a time or step limit, a cancel, `End`, `dispose()`), an operation still in
progress (a `CopyFolder` waiting on an asynchronous file system) stops at its next call instead of
going on after `run` resolved. Copying or moving a folder into itself is refused by the
platform's identity of each folder (the device and file number on Node), so another name of the
same folder (an 8.3 short name) does not get past it.

The confinement is tested with hostile paths (`..\..\`, `C:\..\`, `D:\`, `\\server\share`,
`\\?\C:\`, `\\.\PhysicalDrive0`, `CON`, `nul.txt`, `a.txt:stream`, `a.txt::$DATA`, `a.txt.`)
including names a program gives a `Folder` object (`CreateTextFile`, `SubFolders.Add`) and every
path the runtime builds from a listing or a copy target, and with links and junctions out of and
inside the root, dangling ones included (`src/runtime/files/paths.test.ts`,
`src/runtime/objects/fso.test.ts`, `src/node/index.test.ts`).

Never granted by `browserPlatform` or `nodePlatform`: the network, DLLs, `Shell`, `SendKeys`,
`AppActivate`, the registry, and COM classes nobody registered. A host can provide its own function
for a [declared procedure or `Shell`](./platforms#declared-procedures-and-programs); that function is
your code, it runs with your privileges, and its arguments are untrusted.

## What is refused

| Feature                                                                                                                                                          | Error                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Calling a `Declare`d DLL procedure without a platform function                                                                                                   | 445, "Calling the DLL procedure X (Declare) is not supported in this environment"; the `Declare` itself is a load warning |
| `CreateObject` (except `Scripting.Dictionary`, `Scripting.FileSystemObject`, `VBScript.RegExp` and platform classes), `GetObject` without a platform `getObject` | 429, "ActiveX component can't create object"                                                                              |
| `Shell`, `SendKeys`, `AppActivate`, unless the platform has them                                                                                                 | 445, "... is not supported in this environment"                                                                           |
| File I/O: `Open`, `Close`, `Print #`, `Input #`, `Get`, `Put`, `Dir`, `Kill`, `FileCopy`, `MkDir`, `FileLen`, ..., unless the platform has files                 | 445, naming the statement or function                                                                                     |
| Registry settings: `GetSetting`, `SaveSetting`, `DeleteSetting`, `GetAllSettings`, unless the platform has settings                                              | 445                                                                                                                       |
| `MsgBox`, `InputBox` without a `session.ui`                                                                                                                      | 445                                                                                                                       |

A host that wants a macro to reach one of these (say, reading a file the user picked) exposes
its own object for it instead, with its own checks.

::: code-group
<<< @/examples/refused.ts [refused.ts]
<<< @/examples/refused.output.txt [output]
:::

## Next

That completes the path. The reference topics start with
[Parsing and inspecting](./parsing); the [glossary](./glossary) explains the terms used here.
