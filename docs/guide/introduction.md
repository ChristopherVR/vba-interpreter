# What it is

`vba-interpreter` is a library for working with VBA (Visual Basic for Applications) source code
in JavaScript, without Office. It reads macro source, tells you what is in it, and runs it inside
a sandbox you control.

It is format-neutral: it works on module source text, not on Office files. Reading the
`vbaProject.bin` of a workbook or document belongs to a container library (the compound file and
[MS-OVBA] decompression); the object model a macro talks to (`Range`, `Document`, `Slide`) is
supplied by the host application through the [host object protocol](./host-objects).

## What you can do with it

- **Inspect macros** without running them: list the procedures of a module, see which ones the
  Macros dialog would show, and flag the ones that run on their own (`Auto_Open`,
  `Workbook_Open`, `WithEvents` handlers) before a user trusts a document. See
  [Parsing VBA](./parsing).
- **Build editor features**: highlighting tokens, diagnostics in the VBA editor's wording, a
  syntax tree with source spans, and a bound semantic model (what every name refers to). See
  [The semantic layer](./semantic).
- **Run macros** against your own object model, with `MsgBox`, `InputBox` and `Debug.Print`
  routed to your UI, and every run bounded in steps, time, call depth and memory. See
  [Running macros](./running) and [Limits, cancellation and security](./security).
- **Build another executor** (a compiler, a debugger) on the same runtime, semantic model and
  conformance corpus. See [The executor contract](./executor-contract).

## The pieces

| Subpath                    | What it holds                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `vba-interpreter`          | `createInterpreter` and the executor contract types: the usual entry point.                                      |
| `vba-interpreter/lang`     | Lexer, conditional compilation, parser, syntax tree, procedure listing and highlighting. Knows text only.        |
| `vba-interpreter/runtime`  | VBA's values, coercions, operators, `Err`, the standard library and the host object protocol. Knows values only. |
| `vba-interpreter/semantic` | Binds a parsed project: symbols, scopes, static types, call sites and compile errors.                            |
| `vba-interpreter/exec`     | The executor contract (`VbaProgram`, `VbaRunResult`, limits): types and defaults only.                           |
| `vba-interpreter/interp`   | The tree-walking interpreter (`createInterpreter`, `Interpreter`).                                               |

Each subpath imports only the layers below it; [Architecture](../architecture) shows how they fit.

## What it is not

- Not a COM server or an Office automation bridge. A macro that calls `CreateObject`, a `Declare`d
  DLL function, `Shell` or the file system gets the run-time error a VBA user would recognise,
  never a silent no-op. See [Compatibility](./compatibility).
- Not a p-code reader. Only source text is executed; the compiled cache in Office files is never
  decoded.
- Not a UserForm renderer. Form modules run as code; drawing forms is the host's job.

## How it is checked

The language rules come from the [MS-VBAL] specification and Microsoft's public VBA reference.
Behaviour that the specification leaves open was observed in real Excel through its documented
COM automation: a [conformance corpus](./conformance) of macros with their captured output, and
thousands of runtime values (conversions, formats, dates, financial functions). Nothing inside
Office is disassembled, decompiled or hooked.

[MS-VBAL]: https://learn.microsoft.com/openspecs/microsoft_general_purpose_programming_languages/ms-vbal/d5418146-0bd2-45eb-9c7a-fd9502722c74
[MS-OVBA]: https://learn.microsoft.com/openspecs/office_file_formats/ms-ovba/575462ba-bf67-4190-9fac-c275523c75fc
