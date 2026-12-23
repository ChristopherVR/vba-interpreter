# Platforms and engines

A macro that reads a CSV file, writes a report or keys a `Scripting.Dictionary` needs more than a
pure sandbox. This page shows how to grant a program exactly those capabilities, in a browser or
in Node, and how to run the same program on either executor.

## What a platform is

A **platform** is the set of outside capabilities one program may use. You build one and pass it
as `options.session.platform`; nothing is ambient. Without one the program runs on
`SANDBOX_PLATFORM`, which grants nothing: every file statement and function raises error 445,
`Environ` reads `""`, and `CreateObject` makes only the built-in objects.

| Capability                                                                                                  | Sandbox (default)   | `browserPlatform`                                 | `nodePlatform`                                  |
| ----------------------------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------- | ----------------------------------------------- |
| Files: `Open`, `Print #`, `Input #`, `Get`, `Put`, `Dir`, `Kill`, `Name`, `MkDir`, `FileCopy`, `FileLen`... | 445                 | an in-memory folder, or an OPFS folder you choose | one host folder, read-only unless `write: true` |
| `Environ`                                                                                                   | `""` for every name | the variables you pass                            | only the names you list (or `'all'`)            |
| Clock (`Now`, `Date`, `Timer`)                                                                              | the machine clock   | the machine clock, or yours                       | the machine clock, or yours                     |
| `CreateObject`                                                                                              | built-ins only      | built-ins and your classes                        | built-ins and your classes                      |
| `GetSetting`, `SaveSetting`                                                                                 | 445                 | the `settings` you pass                           | the `settings` you pass                         |
| `GetStandardStream`                                                                                         | 445                 | the `standardStreams` you pass                    | the `standardStreams` you pass                  |
| `Declare`d procedures                                                                                       | 445                 | the functions you pass                            | the functions you pass                          |
| `Shell`, `SendKeys`, `AppActivate`                                                                          | 445                 | refused                                           | refused                                         |
| Calls back [after an await](./host-objects#calling-back-after-an-await)                                     | `reentry()`         | `reentry()`                                       | recognised                                      |
| Network, DLLs, other COM servers                                                                            | refused             | refused                                           | refused                                         |

The smallest case: a folder in memory that the macro reads and writes.

::: code-group
<<< @/examples/platform-quick.ts [platform-quick.ts]
<<< @/examples/platform-quick.output.txt [output]
:::

The interface is `VbaPlatform` (from `vba-interpreter/runtime`): `files`, `environ`,
`environList` (for `Environ(1)`), `clock`, `settings`, `standardStreams`,
`objects`, `getObject`, `declares`, `shell`, `sendKeys` and `appActivate`, each optional. The two helpers below build one; you can also write
your own.

## In a browser

`vba-interpreter/browser` has an in-memory file system, which you can seed with files and read
back afterwards, and `OpfsFileSystem` over a folder of the origin private file system. The macro
sees the folder as drive `C:`.

::: code-group
<<< @/examples/platform-browser.ts [platform-browser.ts]
<<< @/examples/platform-browser.output.txt [output]
:::

For files that should survive a reload, hand it an OPFS folder instead:

<<< @/examples/typecheck-only/platform-opfs.ts [platform-opfs.ts]

The memory file system is bounded: 64 MiB and 10,000 entries in all by default
(`maxTotalBytes`, `maxEntries`), besides the per-file limits below.

## In Node

`vba-interpreter/node` confines the program to one folder you name. Every path is resolved under
it; `..` above it, other drives, UNC paths, device names (`CON`, `NUL.txt`), alternate data
streams and links are refused (a link or junction is never followed, wherever it leads). Writing
is off unless you pass `write: true`, and `Environ` reads only the variables you list. What a
program may add to the folder is bounded: 256 MiB and 10,000 new files and folders by default
(`maxTotalBytes`, `maxEntries`, error 61 past them; a rewritten file counts what it grew by, a
deleted one gives back what it held); `NodeFileSystem.resetUsage()` starts the
count again for a platform you reuse.

::: code-group
<<< @/examples/platform-node.ts [platform-node.ts]
<<< @/examples/platform-node.output.txt [output]
:::

## How files behave

The file statements are implemented once, in the runtime, and follow what Excel does (the
`file_` cases of the [conformance corpus](./conformance) were captured from it): `Print #` zones
and `Width #`, `Write #` quoting, how `Input #` types each field, `Loc` and `Seek` in each mode,
`EOF` of Binary files, the record layout of `Get` and `Put`, which files may be open twice, and
the error numbers of every refusal.

- File statements use the session's [ANSI code page](./session#ansi-code-pages) with CR LF line endings.
  Set the same `ansiCodePage` on `MemoryFileSystem` to encode its initial strings and decode
  `readText` results. Both default to 1252. `Uint8Array` seeds and `snapshot()` keep exact bytes.
- On double-byte pages 932, 936, 949 and 950, [Input](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/input-function)
  counts decoded characters. For example, after reading `Aあ`, the next byte position is 4.
  `Seek` and `LOF` keep their byte units. TextStreams use the selected page in ANSI mode only.
- The double-byte [Get](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/get-statement)
  and [Put](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/put-statement)
  implementation uses encoded byte lengths for String descriptors. For a top-level Binary
  String read, size the destination to the number of bytes. A fixed field reserves its
  declared byte width. Extra space padding may be shortened, and data that cannot fit
  raises error 59. These record choices and malformed byte handling are covered by local
  tests, pending comparison with Chinese, Japanese and Korean Office installations.
- Top-level Binary arrays transfer only their elements. For a dynamic array, use
  `ReDim` before reading to choose the bounds. Random records and array fields
  in user-defined types carry the dimensions of a dynamic array. For example,
  `ReDim a(1 To 5, 1 To 10)` for an Integer array writes 100 data bytes in Binary
  mode and 118 bytes in Random mode. The extra 18 bytes store a two-byte rank
  and each dimension's four-byte count and four-byte lower bound. Fixed-size
  arrays never use that descriptor.
- A Variant that holds an array or a Decimal can be written with `Put` and read back with `Get`.
- `fileGetInto(session, number, record, target, shape)` reads into a runtime `Ref`.
  Array values are populated in place so fixed arrays can receive records.
- An open file is read when it is opened and written back when it is closed, at the end of each
  run, and on `End`, `Reset` or `dispose()`. The statements in between never wait.
- Each file is limited to 16 MiB, a program to 64 open files and its open files together to
  64 MiB of memory by default; pass `limits: { maxFileBytes, maxOpenFiles, maxOpenBytes }` to the
  file system to change them. Passing the size limits raises error 61 (Disk full), or 7 (Out of
  memory) when opening a file would pass `maxOpenBytes`; too many files raise error 67.
- File work stops with the run: once a run has ended (a limit, a cancel, `dispose()`), an
  operation still waiting on an asynchronous file system makes no further call.
- `Input(n, #f)` and `Input$(n, #f)` read characters. [InputB](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/input-function)
  and `InputB$` read raw bytes from Input or Binary files. They preserve NULs, any
  byte-order mark, and an unmatched final byte. Use `LenB` to count the result and
  `AscB` or `MidB` to inspect it. For example, reading bytes 65, 0, 255 yields
  three bytes and one complete UTF-16 code unit. A short read raises error 62.
- Lock clauses, `Lock` and `Unlock`
  are accepted and do nothing: one program owns its files.

## Built-in objects

`CreateObject` makes these on every platform, written in the runtime so both executors share
them:

| ProgID                       | What works                                                                                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Scripting.Dictionary`       | everything, with Excel's key equality, `CompareMode`, live `For Each` and `HashVal`                                                                                                                    |
| `VBScript.RegExp`            | `Pattern`, `Global`, `IgnoreCase`, `MultiLine`, `Test`, `Execute`, `Replace`, `Matches`, `SubMatches`, including self-referential back references inside repetitions                                   |
| `Scripting.FileSystemObject` | path functions everywhere; files, folders, `TextStream` and drives over the platform's files (445 without them); sizes and special folders when the file system gives `driveInfo` and `specialFolders` |

Anything else raises 429, as Excel does for a class that is not registered.

### Standard streams

[GetStandardStream](https://learn.microsoft.com/en-us/previous-versions/y6hbz9es%28v=vs.85%29) returns
a `TextStream` over the platform's `standardStreams`: `stdin()` gives the next piece of text (`""`
at the end), `stdout(text)` and `stderr(text)` take what is written, and each may return a Promise.
One left out raises 445. No stream is connected to the process by itself; in Node, `stdout` can be
`(text) => void process.stdout.write(text)`. Input is read only as far as a member needs, and
every `TextStream` over it goes on from the same place. Without the `Unicode` argument, output
keeps only the characters of the session's ANSI code page.

## Your own objects

Register classes by ProgID; they come before the built-ins, so a host can also replace one. This
macro uses two built-ins and one class of the host's:

::: code-group
<<< @/examples/platform-objects.ts [platform-objects.ts]
<<< @/examples/platform-objects.output.txt [output]
:::

A factory receives the session, so an object can use its locale and limits. `GetObject` goes to
the platform's `getObject(pathname, class)` and raises 429 without one.

## Declared procedures and programs

No DLL is ever loaded. A host can stand in for a `Declare`d procedure with a function of its own in
`declares`, keyed by library and entry point. The key ignores case and `.dll`, and an `Alias` is the
entry point:

::: code-group
<<< @/examples/platform-declares.ts [platform-declares.ts]
<<< @/examples/platform-declares.output.txt [output]
:::

The function gets one reference per declared parameter, converted to the declared type. Setting one
changes the caller's variable when it was passed `ByRef`, or is a String variable passed `ByVal`,
which a DLL uses as a buffer. It may return a Promise, and its result is converted to the declared
type. Any other declared procedure loads with a warning and raises 445 when called.

`shell(command, windowStyle)`, `sendKeys(keys, wait)` and `appActivate(title, wait)` work the same
way on a platform you write yourself. The two helpers never provide them: a program that may start
programs is no longer sandboxed, so check every command against your own list first.

## Choosing an engine

The platform is part of the session options of the shared [executor contract](./executor-contract),
so it does not depend on which executor runs the program. Any `CompileVba` takes the same options:

::: code-group
<<< @/examples/platform-engine.ts [platform-engine.ts]
<<< @/examples/platform-engine.output.txt [output]
:::

The file statements, the built-in objects and their errors live in the runtime, so a program
behaves the same on either engine; an executor only evaluates the statement's operands. Pick the
interpreter for the fastest start and the smallest bundle; pick a compiled engine when a macro
runs long loops and the compile cost pays off.

## Writing a file system

Implement `VbaFileSystem` to put a program's files anywhere (a zip, a server you trust, a
document's embedded parts). Paths reach you already checked and resolved, as an array of names
under your root; you never see `..`, a drive or a device name. Methods may return Promises, and
fail with `VbaRuntimeError` carrying VBA's numbers: 53 file not found, 76 path not found,
58 already exists, 75 access error, 61 disk full. Never follow a link out of your root (the Node
file system follows none at all). When two paths can name the same entry (short names, links,
case), report a stable `id` in `stat` (a device and file number): the runtime uses it to refuse
copying or moving a folder into itself.

## Next

[Keep untrusted macros safe](./security#platforms) has the threat model of each platform.
