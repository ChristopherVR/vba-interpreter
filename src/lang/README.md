# VBA language front end

The VBA lexer, conditional compilation, parser and syntax tree, written from [MS-VBAL] (the VBA
Language Specification) and Microsoft's public VBA language reference. Two executors use it: a
tree-walking interpreter and a VBA-to-JavaScript compiler. The tree is detailed enough to run or
compile a module without reading the source again. The VBA editor uses the same code for
highlighting and for the Macros dialog.

The directory is self-contained: it imports only its own files (and `vitest` and `node:` modules
in tests), so it can move to its own package unchanged. It has no DOM, no network access and no
`eval`.

```ts
import { listProcedures, parseModule, tokenizeForHighlight } from './index';

const { module, diagnostics } = parseModule(source, { constants: { Win64: false } });
const macros = listProcedures(module, { host: 'excel' }).filter((p) => p.isMacro);
```

## API

| Export                                             | What it does                                                                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `parseModule(source, options?)`                    | Parses a module (exported `.bas`/`.cls`/`.frm` text or a decompressed module stream) and returns `{ module, diagnostics }`. |
| `parseExpression(source, options?)`                | Parses a single expression (Immediate window, watches) and returns `{ expression, diagnostics }`.                           |
| `tokenize(source, options?)`                       | Returns the raw tokens, trivia and lexical diagnostics, without the header or conditional compilation.                      |
| `tokenizeForHighlight(source, options?)`           | Returns `{ kind, span }` tokens for colouring, in source order. It tolerates every error.                                   |
| `listProcedures(source \| module, options?)`       | Lists each procedure's name, kind, scope, spans, parameters, `isMacro`, `macroName` and `autoExec`.                         |
| `forEachChild(node, visit)`                        | Visits the direct child nodes of any node, for walking the tree without recursion.                                          |
| `dateSerial(parts)`                                | Converts date parts to an OLE Automation date serial.                                                                       |
| `DEFAULT_CONDITIONAL_CONSTANTS`                    | `VBA6`, `VBA7`, `Win32`, `Win64` (-1) and `Win16`, `Mac` (0), the values on 64-bit Office for Windows.                      |
| `DEFAULT_TWO_DIGIT_YEAR_MAX`, `DEFAULT_DATE_ORDER` | The defaults of the date literal options (below).                                                                           |
| `DEFAULT_VBA_LANG_LIMITS`, `VbaLangLimitError`     | The bounds (below) and the error thrown when a hard bound is exceeded.                                                      |

Every entry point takes `LexicalOptions`:

- `limits` overrides individual bounds.
- `currentYear` is the year of a date literal that omits one (`#1/2#`). The front end reads the
  system clock only when it is not given, in `resolveLexicalOptions`; pass it for reproducible
  results.
- `twoDigitYearMax` (default `DEFAULT_TWO_DIGIT_YEAR_MAX`, 2049) is the last year a one- or
  two-digit year can mean: with 2049, `#1/2/49#` is 2049 and `#1/2/50#` is 1950, as the VBA
  editor read them.
- `dateOrder` (default `DEFAULT_DATE_ORDER`: `mdy`, `ymd`, `dmy`) is the order in which a date
  of three numbers is tried; the first reading that names a real date wins. The default is what
  the VBA editor did on a machine whose short date is `yyyy-MM-dd`; another locale may try its
  own order second.

`ParseOptions` adds two fields:

- `constants` is merged over the defaults. Names are case-insensitive and `true` is -1.
- `moduleKind` (`standard`, `class`, `document` or `form`) comes from the project's `dir` stream
  when the caller knows it. Without it the kind is inferred: a `Begin {clsid}` form header makes
  a `form`, `VB_Base` a `document`, and `VERSION ... CLASS` or class attributes a `class`.

## Literals

The tables in `__fixtures__/office-literals.json` and `__fixtures__/office-dates.json` were read
from the VBA editor through Office's object model, and the tests check every row.

- Number literals ([MS-VBAL] 3.3.2): a whole number without a suffix is an Integer below 32768,
  a Long below 2^31 and a Double above (`2147483648` is a Double). `&H` and `&O` literals without
  a suffix are an Integer up to 16 bits and a Long up to 32 bits, read as two's complement
  (`&HFFFF` is -1), and a Syntax error past 32 bits; `&177777` is octal. They take only `%`, `&`
  and `^`. A literal that does not fit its type, or a suffix its form cannot take (`1.5%`, `1$`,
  `&HFF#`), is reported as `Syntax error` (code `overflow` or `invalid-number`). `1.e5` is the
  Double 100000.
- A Currency literal carries its exact value in `exact` (`{ mantissa, scale: 4 }`, the mantissa
  in decimal text, rounded half to even), since a Double cannot hold every Currency.
- A Single literal's `value` is already rounded to single precision.
- Date literals ([MS-VBAL] 3.3.3) accept the forms in the table: numbers separated by `/`, `-`,
  `,` or spaces, English month names, and times with `:` or `.` and an optional AM/PM (which
  applies to hours 0 to 12, so `#0:00 PM#` is noon). Two numbers are a month and day of the
  current year when that is a real date, else a month and year (`#2/30#` is 2030-02-01). A closed
  `#...#` that is not a valid date is a `Syntax error` (`#2/29/2001#`).
- `#` starts a file number only where VBA takes one: after `Print`, `Write`, `Input`, `Line
  Input`, `Get`, `Put`, `Seek`, `Close`, `Lock`, `Unlock` and `Width` at the start of a statement
  (also written `Print#1`), after `As` in `Open`, after a comma in `Close`, and as the second
  argument of `Input(n, #f)` and `InputB`. Elsewhere it starts a date literal: `Debug.Print
  #1/2/2003#` prints a date.

## Error handling and bounds

The parser never throws on bad code. Each problem becomes a `VbaDiagnostic`
(`{ code, message, severity, span }`), and the messages follow the VBA editor's wording
(`Expected: End Sub`, `Block If without End If`, `Next without For`). The parser skips to the end
of the bad statement and continues, and it still returns a partial tree. Diagnostics inside code
that conditional compilation excludes are dropped.

All source is untrusted input, so `VbaLangLimits` bounds the work:

| Limit                  | Default | Over the limit                                                                |
| ---------------------- | ------- | ----------------------------------------------------------------------------- |
| `maxSourceLength`      | 4 Mi    | `VbaLangLimitError`                                                           |
| `maxTokens`            | 1 M     | `VbaLangLimitError`                                                           |
| `maxNestingDepth`      | 256     | `too-complex` diagnostic, and the statement (or header block) is skipped      |
| `maxLineContinuations` | 24      | `too-many-line-continuations` diagnostic (VBA's own limit); parsing continues |
| `maxDiagnostics`       | 1000    | Later diagnostics are counted in one final `too-many-diagnostics` entry       |

The nesting depth counts each block, parenthesis, unary operator, operator in a chain and
`.member` or `(args)` link. That bounds the parser's stack and also the depth of every tree it
returns, so an executor can walk the tree recursively. Every scan is linear. Date literals,
`[foreign names]` and number literals have bounded look-ahead, so a line full of unclosed `#`, `[`
or `"` characters is not scanned repeatedly. Header `Begin` blocks nest up to `maxNestingDepth`.
Every parse loop goes through one guard (`ParseLoop`) that requires each iteration to consume a
token, and every recovery skips at least one token, so no input can stall the parser;
`parser/progress.test.ts` checks on random input that the guard is never needed.
`bounds.test.ts` holds the generated hostile inputs.

## Conditional compilation

`#Const`, `#If`, `#ElseIf`, `#Else` and `#End If` are applied to the token stream before parsing
([MS-VBAL] 3.4). Tokens in inactive branches are dropped, and their source ranges are listed in
`module.inactiveRanges`. Each directive is kept in `module.directives` with its parsed expression
and value. Inactive branches are not parsed and their diagnostics are not reported, so Mac-only
code does not have to be valid on Windows. Conditions may use literals, constants, every operator
and `Abs Sgn Int Fix Len CBool CInt CLng CByte CDbl CSng CStr`. As in VBA, `True` is -1 and `Not 1`
is -2, which is true, and `CInt`, `CLng` and `CByte` round half to even. A constant is a Variant
(an undefined one holds 0), so it compares with a string as text (`Undefined = ""` is false,
`Undefined = "0"` true), while a typed string and a number compare as numbers or fail with Type
mismatch (`"abc" = 0`). `#EndIf` is read as `#End If`. As the VBA editor does, `#Else` followed by
anything (`#Else If x Then`) is a branch that is never compiled and is not the `#Else`: a later
`#ElseIf` or `#Else` still applies, and when an earlier branch was taken it is a Syntax error.

## The tree

Every node has `kind` (its discriminant) and `span`. A span is `{ start, end }`, each a
`{ offset, line, column }` with a 0-based UTF-16 offset and a 1-based line and column. A node's
span covers the spans of its children, and a statement's span runs from its first token to its
last (`spans.test.ts` checks both over the corpus and every statement kind). Names are
`NameRef { name, suffix, bracketed }`: `name` is as written, without brackets or the type suffix
(`$ % & ^ ! # @`). Compare names case-insensitively. Types are
`TypeRef { name, parts, builtin }`, where `builtin` is set for a single reserved type name such
as `Long`.

### Module

`ModuleNode` holds:

- `moduleKind` and `name` (from `VB_Name`);
- `header`, the `VERSION` line and `BEGIN ... END` block of exported files, with raw property
  values and nested control blocks;
- `members`, in source order;
- `trivia`: comments, `Rem` comments and line continuations;
- `directives` and `inactiveRanges`.

A member (`ModuleMember`) is one of:

- the options `OptionExplicit`, `OptionBase { base }`, `OptionCompare { mode }` and
  `OptionPrivateModule`;
- `AttributeStatement { name, values }`, for example `VB_Name` or `Item.VB_UserMemId`;
- `VariableDeclaration { keyword: Dim|Static|Private|Public|Global, declarators }`. Each
  `VariableDeclarator` has `{ name, withEvents, dimensions, asClause }`;
- `ConstDeclaration { scope, declarators: { name, asClause, value } }`;
- `TypeDeclaration { scope, name, members }` and `EnumDeclaration { scope, name, members }`;
- `DeclareStatement { scope, ptrSafe, cdecl, procedureKind, name, lib, alias, parameters, returnType }`.
  It is parsed, but the executors refuse to call it;
- `EventDeclaration`, `ImplementsStatement { type }` and `DefTypeStatement { type, ranges }`;
- `ProcedureDeclaration`, described below.

The parts of a declaration:

- `AsClause { type, isNew, fixedLength, isArray }` covers `As New Collection`, `As String * 10`
  and `As Long()`.
- `ArrayDimensions { bounds }` holds `ArrayBound { lower | null, upper }` entries. An empty list
  means a dynamic array, `a()`.
- `Parameter { name, optional, passing: ByVal|ByRef|null, paramArray, isArray, asClause, defaultValue }`.
  A null `passing` means the default, ByRef.

`ProcedureDeclaration` has these fields:

- `procedureKind`: `Sub`, `Function`, `PropertyGet`, `PropertyLet` or `PropertySet`;
- `scope`: `Public`, `Private`, `Friend` or null (Public);
- `isStatic`, `name`, `parameters` and `returnType`;
- `body`, a list of statements;
- `attributes`, the `Attribute Name.VB_*` lines inside the procedure;
- `endSpan`, which is null when `End Sub` is missing.

### Statements

Statements are listed in source order. A `Label { label }` statement stands where a label or line
number is defined; the statements that follow it on the same line come after it. Every
`LabelRef` has `{ name, isLineNumber }`.

| Kind                                            | Fields                                                                                                                                        |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `Assignment`                                    | `assignment: Let\|Set`, `explicitLet`, `target`, `value`                                                                                      |
| `Call`                                          | `callee`, `args`, `explicitCall`; without `Call`, `Foo (x)` keeps `x` as a `Paren` (it is passed ByVal)                                       |
| `If`                                            | `form: block\|singleLine`, `branches: IfBranch { condition, body }[]`, `elseBody \| null`                                                     |
| `SelectCase`                                    | `subject`, `cases: CaseClause { tests, body }[]`, `elseBody`; a test is `CaseValue`, `CaseRange { from, to }` or `CaseIs { operator, value }` |
| `For`                                           | `counter`, `start`, `end`, `step`, `body`, `nextCounter`, `sharedNext` (`Next j, i` closes two loops)                                         |
| `ForEach`                                       | `element`, `collection`, `body`, `nextCounter`, `sharedNext`                                                                                  |
| `DoLoop`                                        | `condition: LoopCondition { mode: While\|Until, position: pre\|post, expression } \| null`, `body`                                            |
| `While`, `With`                                 | `condition` / `object`, `body`                                                                                                                |
| `Exit`                                          | `target: Do\|For\|Function\|Property\|Sub`                                                                                                    |
| `GoTo`, `GoSub`                                 | `label`                                                                                                                                       |
| `Return`, `Stop`, `End`                         | (none)                                                                                                                                        |
| `OnError`                                       | `local`, `action: goto\|resumeNext\|disable (GoTo 0)\|clear (GoTo -1)`, `label`                                                               |
| `Resume`                                        | `action: retry\|next\|label`, `label`                                                                                                         |
| `OnGoTo`                                        | `selector`, `gosub`, `labels`                                                                                                                 |
| `ReDim`                                         | `preserve`, `clauses: { target, bounds, asClause }[]`                                                                                         |
| `Erase`                                         | `targets`                                                                                                                                     |
| `RaiseEvent`                                    | `name`, `args`                                                                                                                                |
| `MidAssignment`                                 | `function: Mid\|MidB`, `target`, `start`, `length`, `value`                                                                                   |
| `LSet`, `RSet`                                  | `target`, `value`                                                                                                                             |
| `Name`, `Error`                                 | `oldPath`, `newPath` / `number`                                                                                                               |
| `Print`                                         | `channel: debug\|file`, `fileNumber`, `items: OutputItem { form: value\|spc\|tab, value, separator: ;\|,\|null }[]`                           |
| `Open`                                          | `path`, `mode`, `access`, `lock`, `fileNumber`, `recordLength`                                                                                |
| `Close`, `Input`, `LineInput`, `Write`          | `fileNumbers` / `fileNumber` with `targets`, `target` or `items`                                                                              |
| `Get`, `Put`, `Seek`, `Lock`, `Unlock`, `Width` | `fileNumber` and `recordNumber`, `target`, `position`, `from`/`to` or `width`                                                                 |
| `VariableDeclaration`, `ConstDeclaration`       | local `Dim`, `Static` and `Const`                                                                                                             |
| `InvalidStatement`                              | code that could not be parsed; a diagnostic covers the same span                                                                              |

A statement's `fileNumber` is the expression without its `#`.

### Expressions

| Kind                                                              | Fields                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NumberLiteral`                                                   | `value`, `literalType` (Integer, Long, LongLong, Single, Double or Currency, per [MS-VBAL] 3.3.2), `radix`, `suffix`, `text`, `bigValue` (exact decimal text for a LongLong beyond 2^53) and `exact` (a Currency's exact value, see Literals) |
| `StringLiteral`                                                   | `value`, with doubled quotes already undone                                                                                                                                                                                                   |
| `DateLiteral`                                                     | `value` (OLE serial), `parts { year, month, day, hour, minute, second, hasDate, hasTime }`                                                                                                                                                    |
| `BooleanLiteral`, `NothingLiteral`, `EmptyLiteral`, `NullLiteral` | (`value` on booleans)                                                                                                                                                                                                                         |
| `Name`, `Me`                                                      | `name`                                                                                                                                                                                                                                        |
| `MemberAccess`, `DictionaryAccess`                                | `object` (null inside `With`: `.x`, `!x`), `member` / `key`                                                                                                                                                                                   |
| `CallOrIndex`                                                     | `target`, `args`: a call, an index or a default member, which the executor resolves                                                                                                                                                           |
| `Argument`                                                        | `value` (null when omitted, `f(1, , 3)`), `name` (`name:=`), `byVal`                                                                                                                                                                          |
| `Paren`                                                           | `expression`                                                                                                                                                                                                                                  |
| `Unary`                                                           | `operator: - \| + \| Not`, `operand`                                                                                                                                                                                                          |
| `Binary`                                                          | `operator`, `left`, `right`                                                                                                                                                                                                                   |
| `TypeOf`, `New`, `AddressOf`                                      | `expression` and `type` / `type` / `procedure`                                                                                                                                                                                                |
| `FileNumber`                                                      | `expression` (`#1` inside `Input(5, #1)`)                                                                                                                                                                                                     |
| `InvalidExpression`                                               | (none)                                                                                                                                                                                                                                        |

Operator precedence follows [MS-VBAL] 5.6.9, from tightest to loosest:

1. `^`
2. unary `-`
3. `*` and `/`
4. `\`
5. `Mod`
6. `+` and `-`
7. `&`
8. comparisons (`=`, `<>`, `<`, `>`, `<=`, `>=`, `Like`, `Is`)
9. `Not`
10. `And`
11. `Or`
12. `Xor`
13. `Eqv`
14. `Imp`

Every binary operator is left-associative, `^` included, so `-2 ^ 2` is -4 and `2 ^ 3 ^ 2` is 64.

## Macros and code that runs without a click

`listProcedures` sets `isMacro` for a Sub that is not Private and can be called without
arguments: every parameter is `Optional` and none is a `ParamArray`. The Sub must be in a standard
module that does not use `Option Private Module`, or in a document module (`ThisWorkbook`,
`Sheet1`, `ThisDocument`); PowerPoint has no document modules. Functions, Properties, class
modules and form modules have no macros. `macroName` is the name the Macros dialog shows: Excel qualifies document-module macros
(`ThisWorkbook.Foo`, `Sheet1.Foo`), Word does not, and Visio qualifies both `ThisDocument` and
standard-module macros (`ThisDocument.Foo`, `Std1.Foo`). Pass `host` to apply a product's rules;
`__fixtures__/office-macros.json` holds the dialogs of Excel, Word, PowerPoint and Visio the
tests check against.

`autoExec` marks procedures that run without the user starting them, so the trust bar can warn
about them:

- `auto-macro`: `Auto_Open`, `Auto_Close`, `Auto_Activate`, `Auto_Deactivate`, `AutoOpen`,
  `AutoClose`, `AutoExec`, `AutoNew` and `AutoExit` in a standard or document module, and `Main`
  in a standard module named `AutoExec`, `AutoOpen`, `AutoNew`, `AutoClose` or `AutoExit`;
- `document-event`: `Workbook_*`, `Worksheet_*`, `Chart_*`, `Document_*` and `Presentation_*`
  Subs in a document module;
- `withevents-handler`: a Sub named `<variable>_<event>`, where `<variable>` is a `WithEvents`
  variable of the same class, document or form module (`App_WorkbookOpen`); the longest declared
  variable wins, so `my_app_NewWorkbook` belongs to `my_app`;
- `control-event`: in a document module, a handler of an ActiveX control for an event that can
  fire as the document opens or draws (`Change`, `GotFocus`, `Layout`, `Painted`, `Resize`, as in
  `TextBox1_Change` or `InkPicture1_Painted`). Form modules are left out: their controls run only
  once code shows the form.

`autoExec.runs` is false when the host is known not to run the procedure: Excel ignores `Auto_Open`
and the other `Auto_` macros in a document module. It is true otherwise.

Detection depends on the module kind. Pass `moduleKind` from the project's `dir` stream when
module streams lack the attributes the kind is inferred from. Ribbon `onLoad` callbacks and form
control `OnAction` macros are named outside the code, so the host must flag them.

## Not covered

- p-code and the performance cache: only source text is read.
- Semantic checks: name resolution, `Option Explicit` violations, type checking, duplicate
  declarations, `Exit Function` inside a Sub, undefined labels and Property parameter shapes.
  These belong to the semantic layer of the executors.
- The VBA editor's normalisation (re-casing and inserting spaces).
- The 1023-character line limit and the 64 KB procedure limit are not enforced.
- Mac and DBCS-specific lexing beyond Unicode letters and spaces in names.
- Date literals were checked on one machine (short date `yyyy-MM-dd`, English month names);
  other locales may order or name fields differently, which `dateOrder` covers only in part.
- `x = a&1` (a type suffix glued to a number) is a Syntax error in VBA but parses here as `a & 1`.
