# Glossary

The VBA and library terms used on this site, in plain words. Terms are in alphabetical order.

### Abort signal

An `AbortSignal` from the web platform. Passing one as `signal` lets your application cancel a
running macro, like a Stop button. See [Cancelling a run](./security#cancelling-a-run).

### Auto-exec procedure

A procedure that runs without anyone choosing it: `Auto_Open`, `Workbook_Open`,
`Document_Open`, or a handler of an application event. `listProcedures` flags them so a host can
ask before running anything. See [Before you run anything](./security#before-you-run-anything).

### ByRef and ByVal

How an argument is passed. **ByRef** (VBA's default) passes the variable itself, so the procedure
can change the caller's variable. **ByVal** passes a copy. Arguments your application passes to
`run` are always ByVal; event arguments are references, so a handler's `Cancel = True` reaches
you.

### Class module

A module that defines a class: its variables are fields, its procedures are methods and
properties, and `New` makes an instance. Instances are objects like any host object.

### Compile error

A problem VBA finds before running anything, such as a `Next` without a `For` or a call to a
procedure that does not exist. They are reported in the VBA editor's wording in
`program.diagnostics`, and a procedure affected by one cannot run.

### Conditional compilation

`#If`, `#Else` and `#Const` lines that include or skip code before it is parsed, often to support
both 32- and 64-bit Office. See [Parsing and inspecting](./parsing).

### Conformance corpus

A set of small macros with the output real Excel produced for each, used to check that the
library behaves the same. See [Conformance corpus](./conformance).

### Debug.Print and the Immediate window

`Debug.Print` writes a line to the VBA editor's Immediate window. Here the lines go to the
`session.debug.print` function you provide.

### Default member

The property VBA uses when an object stands where a value is expected. `Range("A1") = 5` sets
`Range("A1").Value`, because `Value` is the default member of a Range.

### Document module

The module behind a document or one of its parts: `ThisWorkbook`, `Sheet1`, `ThisDocument`. It
extends a host object, so inside it `Me` is that object, and it holds the document's event
handlers such as `Workbook_Open`.

### Executor

The part that runs a VBA project. This library ships one, the interpreter. Any other executor
(a compiler to JavaScript, for instance) implements the same
[executor contract](./executor-contract).

### Host

Your application: the program that uses this library. It provides the objects a macro can reach,
shows `MsgBox` and `InputBox`, and decides what runs.

### Host object

An object your application writes in TypeScript for macros to use, such as a `Range` or a
`Document`. It implements the `VbaObject` interface. See
[Give macros your objects](./host-objects).

### Interpreter

An executor that runs code directly from its syntax tree, statement by statement, without
turning it into another language first. `createInterpreter` returns one.

### Limit

A cap on what one run may do: statements, time, call depth, string and array sizes. Every limit
has a safe default. See [Every limit](./security#every-limit).

### Macro

A public procedure without arguments in a standard or document module, which a user could run
from the Macros dialog. `listProcedures` sets `isMacro` on these.

### Module

One unit of VBA source: a standard module (`Module1`), a class module, a document module or a
form module. A project is a set of modules.

### MS-VBAL and MS-OVBA

Microsoft's published specifications: [MS-VBAL] describes the VBA language, and [MS-OVBA]
describes how VBA projects are stored inside Office files. The parser follows MS-VBAL.

### Object model

The objects an application offers to macros, and how they connect: `Application` has
`Workbooks`, a `Workbook` has `Worksheets`, a `Worksheet` has `Range`s. Here, your host objects
form the object model.

### P-code

A compiled form of VBA that Office caches inside files to start faster. This library never reads
it; only source text runs.

### Procedure

A named block of code: a `Sub` (does something), a `Function` (returns a value) or a `Property`
(reads or sets a value of an object or module).

### Run-time error

An error raised while code runs, with a number and a description, such as error 11 (Division by
zero). A macro can handle it with `On Error`; if it does not, the run ends with status `runtime`.

### Sandbox

A place where code runs with only the access you hand it. Here a macro can reach only your host
objects and session, within its limits.

### Session

Everything outside the program that VBA's library reads: where `MsgBox` and `Debug.Print` go, the
regional settings, the clock and environment variables. See
[Dialogs, output and locale](./session).

### Standard module

A module of plain procedures and variables, such as `Module1`. Its public procedures without
arguments are the macros a user can run.

### Variant

VBA's "any type" value: it can hold a number, a string, a date, an object, an array, `Empty` or
`Null`, and remembers which. Every value in this library has the same shape. See
[Values and the runtime](./values).

### VBA

Visual Basic for Applications, the programming language built into Office applications.

### WithEvents

A variable declared `WithEvents` receives the events of the object stored in it. Its handlers are
named after the variable: `App_NewWorkbook` for a variable `App`. See
[Events](./host-objects#events).

### Worker

A Web Worker: a background thread of a web page or Node process. Running macros in a Worker keeps
the page responsive and lets you terminate a runaway macro. See
[Running in a Worker](./security#running-in-a-worker).

[MS-VBAL]: https://learn.microsoft.com/openspecs/microsoft_general_purpose_programming_languages/ms-vbal/d5418146-0bd2-45eb-9c7a-fd9502722c74
[MS-OVBA]: https://learn.microsoft.com/openspecs/office_file_formats/ms-ovba/575462ba-bf67-4190-9fac-c275523c75fc
