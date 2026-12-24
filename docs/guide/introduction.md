# What it is

vba-interpreter lets a JavaScript or TypeScript program read, check and run the macros inside
Office documents, without Office and without giving those macros access to the machine.

## In plain words

A macro is a small program written in VBA (Visual Basic for Applications), the language built into
Excel, Word, PowerPoint and Access. People use macros to fill spreadsheets, format reports and
automate chores. The macro code lives inside the document.

This library takes that code as text and does three things with it:

- **Reads it.** It turns the text into a structure your program can inspect: which procedures
  exist, which ones run by themselves when the document opens, and what is wrong with the code.
- **Runs it.** It executes a macro step by step, the way the VBA editor would, against objects you
  write (a spreadsheet, a document model, anything).
- **Keeps it contained.** A macro can only touch what you give it. Every run has limits, and
  anything that would reach the files, programs or network of the machine is refused unless you
  grant it.

<PipelineDiagram />

## When to use it

- **Show or check macros before anyone trusts a file.** A document viewer, a mail gateway or an
  upload service can list a file's macros and flag the ones that run on open.
- **Run macros where Office is not installed:** in a web page, a Web Worker, Node or Bun.
- **Build editor features:** syntax colouring, problems in the VBA editor's wording, go to
  definition.
- **Test or port VBA code:** run a workbook's functions in a test suite, or compare their output
  with a rewrite.

## When not to use it

- **To automate a real Office application.** This is not a bridge to Excel or Word. A macro that
  calls `CreateObject("Excel.Application")` or a DLL gets the error a VBA user would see (unless
  your host supplies a stand-in), never a silent no-op.
- **To read Office files.** It works on module source text. Getting that text out of a `.xlsm` or
  `.docm` file is the job of a file-format library (the compound file and [MS-OVBA]
  decompression).
- **To show UserForms.** Form modules run as code; drawing the form is up to your application.
- **To run compiled p-code.** Only source text is executed; the compiled cache in Office files is
  never decoded.

## Words used on this site

A few terms come up everywhere. The [glossary](./glossary) has the rest.

- **Host**: your application, the program that uses this library. It decides which objects a
  macro can reach and where `MsgBox` appears.
- **Host object**: an object you write in TypeScript that a macro can use, such as a `Range` or a
  `Document`. See [Give macros your objects](./host-objects).
- **Executor**: the part that runs a project. This library ships an interpreter; a compiler from
  VBA to JavaScript can implement the same [contract](./executor-contract).
- **[MS-VBAL]**: Microsoft's published specification of the VBA language. The parser follows it.

## The pieces

The package has one entry point for most users and seven subpaths: five for tools that need a
single layer, and two that let macros reach more of the machine they run on. Each of the five only
uses the ones before it.

| Import                     | Use it to                                                                  |
| -------------------------- | -------------------------------------------------------------------------- |
| `vba-interpreter`          | Run macros: `createInterpreter` and the result types. Start here.          |
| `vba-interpreter/lang`     | Read source: parse, list procedures, colour code. Knows text only.         |
| `vba-interpreter/runtime`  | Work with VBA values, conversions, `Err` and the host object protocol.     |
| `vba-interpreter/semantic` | Know what every name means and find compile errors, for editors and tools. |
| `vba-interpreter/exec`     | Write another executor: the contract types, limits and helpers.            |
| `vba-interpreter/interp`   | The interpreter itself (also exported from the root).                      |
| `vba-interpreter/node`     | Grant files, environment variables and more on Node or Bun.                |
| `vba-interpreter/browser`  | Grant files in memory or in browser storage on a web page.                 |

[Architecture](../architecture) shows how the layers fit inside.

## How it is checked

The language rules come from [MS-VBAL] and Microsoft's public VBA reference. Where the
specification leaves behaviour open, it was observed in real Excel through its documented COM
automation: a [conformance corpus](./conformance) of macros with the output Excel produced, and
thousands of runtime values (conversions, formats, dates, financial functions). Nothing inside
Office is disassembled, decompiled or hooked.

[MS-VBAL]: https://learn.microsoft.com/openspecs/microsoft_general_purpose_programming_languages/ms-vbal/d5418146-0bd2-45eb-9c7a-fd9502722c74
[MS-OVBA]: https://learn.microsoft.com/openspecs/office_file_formats/ms-ovba/575462ba-bf67-4190-9fac-c275523c75fc

## Next

[Your first macro](./getting-started) installs the library and runs a macro in five minutes.
