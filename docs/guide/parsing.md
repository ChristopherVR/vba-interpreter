# Parsing and inspecting

This page shows how to read VBA source without running it: get a syntax tree, find problems,
handle `#If` blocks and dates, colour code, and list the macros a document contains.

Everything on this page is in `vba-interpreter/lang`. The front end knows text only: it never
runs code, reads no files and only reads the clock when you do not say what year it is.

## Modules

`parseModule(source, options?)` parses one module: an exported `.bas`, `.cls` or `.frm` file, or a
decompressed module stream from a project. It returns `{ module, diagnostics }`:

- `module.moduleKind` is `standard`, `class`, `document` or `form`. Pass `options.moduleKind`
  when you know it (a project's `dir` stream records it); otherwise it is inferred: a
  `Begin {clsid}` form header makes a `form`, `VB_Base` a `document`, and `VERSION ... CLASS` or
  class attributes a `class`.
- `module.name` is the `VB_Name` attribute, when present.
- `module.header` holds the `VERSION` line and `BEGIN ... END` block of exported files.
- `module.members` are the declarations in source order: options, attributes, variables,
  constants, `Type`, `Enum`, `Declare`, events, `Implements`, `Def*` and procedures. A
  procedure's `body` is its list of statements.
- `module.trivia` keeps comments and line continuations; `module.directives` and
  `module.inactiveRanges` describe conditional compilation.

Every node has a `kind` (its discriminant) and a `span` with 0-based UTF-16 offsets and 1-based
lines and columns. Names keep their spelling; compare them case-insensitively. The
[API reference](/api/lang/) lists every node type and field.

## Diagnostics

The parser never throws on bad code. Each problem is a `VbaDiagnostic`
(`{ code, message, severity, span }`) in the VBA editor's wording, such as `Expected: End Sub`,
`Block If without End If` or `Next without For`, and parsing continues after the bad statement, so
you still get a tree for everything else.

::: code-group
<<< @/examples/parse-diagnostics.ts [parse-diagnostics.ts]
<<< @/examples/parse-diagnostics.output.txt [output]
:::

The parser reports syntax only. Undeclared variables under `Option Explicit`, type mismatches
known at compile time, duplicate declarations and the like are found by the
[semantic layer](./semantic).

The only exception that escapes is `VbaLangLimitError`, thrown when a source exceeds a hard
limit (its length or token count). See [Limits](#limits).

## Conditional compilation

`#Const`, `#If`, `#ElseIf`, `#Else` and `#End If` are applied before parsing. Inactive branches
are not parsed at all, so Mac-only code does not have to be valid on Windows, and their source
ranges are listed in `module.inactiveRanges`.

`options.constants` is merged over `DEFAULT_CONDITIONAL_CONSTANTS`, the values 64-bit Office for
Windows predefines. Names are case-insensitive; `true` means -1.

::: code-group
<<< @/examples/parse-conditional.ts [parse-conditional.ts]
<<< @/examples/parse-conditional.output.txt [output]
:::

Conditions may use literals, constants, every operator and `Abs Sgn Int Fix Len CBool CInt CLng
CByte CDbl CSng CStr`, with VBA's rules: `True` is -1, an undefined constant is 0, and `#Else`
followed by anything is a branch that is never compiled.

## Dates and literals

Date literals such as `#1/2/2003#` are read the way the VBA editor reads them, which depends on
three settings. Each is an option of every entry point (`LexicalOptions`), so the result can be
made independent of the machine:

| Option            | Default                                   | Meaning                                                                              |
| ----------------- | ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `currentYear`     | the clock's year at the call              | The year of a literal that has none (`#1/2#`).                                       |
| `twoDigitYearMax` | `DEFAULT_TWO_DIGIT_YEAR_MAX`, 2049        | The last year a one- or two-digit year can mean: `49` is 2049, `50` is 1950.         |
| `dateOrder`       | `DEFAULT_DATE_ORDER`: `mdy`, `ymd`, `dmy` | The readings tried in turn for three numbers; the first that names a real date wins. |

::: code-group
<<< @/examples/parse-dates.ts [parse-dates.ts]
<<< @/examples/parse-dates.output.txt [output]
:::

Number literals take their VBA type: a whole number is an Integer below 32768, a Long below 2^31
and a Double above; `&H` and `&O` literals are Integer or Long as two's complement (`&HFFFF` is
-1). A Currency literal keeps its exact digits in `exact`, and a LongLong beyond 2^53 its exact
text in `bigValue`. `parseExpression` parses a single expression (an Immediate window line, a
watch).

## Highlighting

`tokenizeForHighlight(source)` returns one `{ kind, span }` token per coloured run, in source
order. It tolerates every error, so it can colour code as it is typed. Kinds are `keyword`,
`type`, `identifier`, `number`, `string`, `date`, `comment`, `operator`, `punctuation`,
`directive`, `continuation`, `header` and `invalid` (see `HighlightKind`).

::: code-group
<<< @/examples/highlight.ts [highlight.ts]
<<< @/examples/highlight.output.txt [output]
:::

For raw tokens and trivia without the header or conditional compilation, use `tokenize`.

## Macros and code that runs without a click

`listProcedures(sourceOrModule, options?)` lists each procedure with what a Macros dialog and a
trust prompt need:

- `isMacro` is true for a Sub that is not Private and can be called without arguments (every
  parameter `Optional`, no `ParamArray`), in a standard module without `Option Private Module`
  or in a document module. Functions, Properties, class and form modules have no macros.
- `macroName` is the name the dialog shows. Pass `host` to apply a product's rules: Excel
  qualifies document-module macros (`ThisWorkbook.Report`), Word does not, PowerPoint has no
  document modules, and Visio qualifies both `ThisDocument` and standard-module macros
  (`ThisDocument.Report`, `Std1.Report`).
- `autoExec` marks procedures that can run without the user starting them, with `kind`,
  `object`, `event` and `runs`:
  - `auto-macro`: `Auto_Open`, `Auto_Close`, `AutoOpen`, `AutoExec`, `AutoNew`, `AutoExit`
    and the like, and `Main` in a module named `AutoExec`, `AutoOpen`, ...;
  - `document-event`: `Workbook_*`, `Worksheet_*`, `Chart_*`, `Document_*` and
    `Presentation_*` handlers in a document module;
  - `withevents-handler`: `<variable>_<event>` for a `WithEvents` variable of the module;
  - `control-event`: a handler of an ActiveX control on the document for an event that can fire
    as the document opens or draws (`TextBox1_Change`, `Frame1_Layout`).

  `runs` is false when the host is known to ignore it: Excel does not run `Auto_` macros that sit
  in a document module.

::: code-group
<<< @/examples/list-macros.ts [list-macros.ts]
<<< @/examples/list-macros.output.txt [output]
:::

The rules were observed in each product's Macros dialog through its documented object model.
Ribbon `onLoad` callbacks and form-control `OnAction` macros are named outside the code, so a
host must flag those itself.

## Walking the tree

`forEachChild(node, visit)` visits the direct children of any node, so a walker needs no table
of node shapes:

::: code-group
<<< @/examples/walk-ast.ts [walk-ast.ts]
<<< @/examples/walk-ast.output.txt [output]
:::

## Limits

Source is untrusted input, so every resource the front end uses is bounded (`VbaLangLimits`,
overridable per call through `options.limits`):

| Limit                  | Default | Over the limit                                                        |
| ---------------------- | ------- | --------------------------------------------------------------------- |
| `maxSourceLength`      | 4 Mi    | `VbaLangLimitError` is thrown                                         |
| `maxTokens`            | 1 M     | `VbaLangLimitError` is thrown                                         |
| `maxNestingDepth`      | 256     | an `Expression too complex` diagnostic; the statement is skipped      |
| `maxLineContinuations` | 24      | VBA's own `Too many line continuations` diagnostic; parsing continues |
| `maxDiagnostics`       | 1000    | later diagnostics are counted in one final entry                      |

The nesting bound also bounds the depth of every tree the parser returns, so walking it
recursively is safe. Every scan is linear in the source.

## Next

[Running macros](./running) covers everything about running code once you have parsed it.
