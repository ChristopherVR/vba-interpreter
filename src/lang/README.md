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

| Export                                         | What it does                                                                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `parseModule(source, options?)`                | Parses a module (exported `.bas`/`.cls`/`.frm` text or a decompressed module stream) and returns `{ module, diagnostics }`. |
| `parseExpression(source, options?)`            | Parses a single expression (Immediate window, watches) and returns `{ expression, diagnostics }`.                           |
| `tokenize(source, options?)`                   | Returns the raw tokens, trivia and lexical diagnostics, without the header or conditional compilation.                      |
| `tokenizeForHighlight(source, options?)`       | Returns `{ kind, span }` tokens for colouring, in source order. It tolerates every error.                                   |
| `listProcedures(source \| module, options?)`   | Lists each procedure's name, kind, scope, spans, parameters, `isMacro` and `autoExec`.                                      |
| `forEachChild(node, visit)`                    | Visits the direct child nodes of any node, for walking the tree without recursion.                                          |
| `dateSerial(parts)`                            | Converts date parts to an OLE Automation date serial.                                                                       |
| `DEFAULT_CONDITIONAL_CONSTANTS`                | `VBA6`, `VBA7`, `Win32`, `Win64` (-1) and `Win16`, `Mac` (0), the values on 64-bit Office for Windows.                      |
| `DEFAULT_VBA_LANG_LIMITS`, `VbaLangLimitError` | The bounds (below) and the error thrown when a hard bound is exceeded.                                                      |

`ParseOptions` has four fields:

- `constants` is merged over the defaults. Names are case-insensitive and `true` is -1.
- `limits` overrides individual bounds.
- `moduleKind` (`standard`, `class`, `document` or `form`) comes from the project's `dir` stream
  when the caller knows it. Without it the kind is inferred: a `Begin {clsid}` form header makes
  a `form`, `VB_Base` a `document`, and `VERSION ... CLASS` or class attributes a `class`.
- `currentYear` gives the year for date literals that omit one.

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
| `maxNestingDepth`      | 256     | `too-complex` diagnostic, and the statement is skipped                        |
| `maxLineContinuations` | 24      | `too-many-line-continuations` diagnostic (VBA's own limit); parsing continues |
| `maxDiagnostics`       | 1000    | Later diagnostics are counted in one final `too-many-diagnostics` entry       |

The nesting depth counts each block, parenthesis, unary operator, operator in a chain and
`.member` or `(args)` link. That bounds the parser's stack and also the depth of every tree it
returns, so an executor can walk the tree recursively. Every scan is linear. Date literals,
`[foreign names]` and number literals have bounded look-ahead, so a line full of unclosed `#`, `[`
or `"` characters is not scanned repeatedly. `bounds.test.ts` holds the generated hostile inputs.

## Conditional compilation

`#Const`, `#If`, `#ElseIf`, `#Else` and `#End If` are applied to the token stream before parsing
([MS-VBAL] 3.4). Tokens in inactive branches are dropped, and their source ranges are listed in
`module.inactiveRanges`. Each directive is kept in `module.directives` with its parsed expression
and value. Inactive branches are not parsed and their diagnostics are not reported, so Mac-only
code does not have to be valid on Windows. Conditions may use literals, constants (an undefined
constant is Empty, so 0), every operator and `Abs Sgn Int Fix Len CBool CInt CLng CByte CDbl CSng
CStr`. As in VBA, `True` is -1 and `Not 1` is -2, which is true.

## The tree

Every node has `kind` (its discriminant) and `span`. A span is `{ start, end }`, each a
`{ offset, line, column }` with a 0-based UTF-16 offset and a 1-based line and column. Names are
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

| Kind                                                              | Fields                                                                                                                                                                                       |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NumberLiteral`                                                   | `value`, `literalType` (Integer, Long, LongLong, Single, Double or Currency, per [MS-VBAL] 3.3.2), `radix`, `suffix`, `text`, and `bigValue` (exact decimal text for a LongLong beyond 2^53) |
| `StringLiteral`                                                   | `value`, with doubled quotes already undone                                                                                                                                                  |
| `DateLiteral`                                                     | `value` (OLE serial), `parts { year, month, day, hour, minute, second, hasDate, hasTime }`                                                                                                   |
| `BooleanLiteral`, `NothingLiteral`, `EmptyLiteral`, `NullLiteral` | (`value` on booleans)                                                                                                                                                                        |
| `Name`, `Me`                                                      | `name`                                                                                                                                                                                       |
| `MemberAccess`, `DictionaryAccess`                                | `object` (null inside `With`: `.x`, `!x`), `member` / `key`                                                                                                                                  |
| `CallOrIndex`                                                     | `target`, `args`: a call, an index or a default member, which the executor resolves                                                                                                          |
| `Argument`                                                        | `value` (null when omitted, `f(1, , 3)`), `name` (`name:=`), `byVal`                                                                                                                         |
| `Paren`                                                           | `expression`                                                                                                                                                                                 |
| `Unary`                                                           | `operator: - \| + \| Not`, `operand`                                                                                                                                                         |
| `Binary`                                                          | `operator`, `left`, `right`                                                                                                                                                                  |
| `TypeOf`, `New`, `AddressOf`                                      | `expression` and `type` / `type` / `procedure`                                                                                                                                               |
| `FileNumber`                                                      | `expression` (`#1` inside `Input(5, #1)`)                                                                                                                                                    |
| `InvalidExpression`                                               | (none)                                                                                                                                                                                       |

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

`listProcedures` sets `isMacro` for a Sub that is not Private and has no parameters. The Sub must
be in a standard module that does not use `Option Private Module`, or in a document module
(`ThisWorkbook`, `Sheet1`, `ThisDocument`); PowerPoint has no document modules. Functions, class
modules and form modules have no macros. Pass `host` to apply a product's rule.

`autoExec` marks procedures that run without the user starting them, so the trust bar can warn
about them:

- `auto-macro`: `Auto_Open`, `Auto_Close`, `Auto_Activate`, `Auto_Deactivate`, `AutoOpen`,
  `AutoClose`, `AutoExec`, `AutoNew` and `AutoExit` in a standard or document module, and `Main`
  in a standard module named `AutoExec`, `AutoOpen`, `AutoNew`, `AutoClose` or `AutoExit`;
- `document-event`: `Workbook_*`, `Worksheet_*`, `Chart_*`, `Document_*` and `Presentation_*`
  Subs in a document module;
- `withevents-handler`: a Sub named `<variable>_<event>`, where `<variable>` is a `WithEvents`
  variable of the same class, document or form module (`App_WorkbookOpen`).

Detection depends on the module kind. Pass `moduleKind` from the project's `dir` stream when
module streams lack the attributes the kind is inferred from. Ribbon `onLoad` callbacks and form
control `OnAction` macros are named outside the code, so the host must flag them.

## Not covered

- p-code and the performance cache: only source text is read.
- Semantic checks: name resolution, `Option Explicit` violations, type checking and duplicate
  declarations. These belong to the executors.
- The VBA editor's normalisation (re-casing and inserting spaces).
- The 1023-character line limit and the 64 KB procedure limit are not enforced.
- Mac and DBCS-specific lexing beyond Unicode letters and spaces in names.
- Date literal ordering follows [MS-VBAL] 3.3.3 as far as the public text allows. Ambiguous forms
  read month/day/year first and fall back to day/month/year. These rules have not been checked
  against the VBA editor yet, because Office's VBA project access is turned off on the reference
  machine.
