---
outline: [2, 3]
---

<script setup>
import { data } from './library.data';
</script>

# What is supported

This page answers "will my macro run?": what works, what is known to behave differently from
Excel today, and what is refused on purpose.

The aim is to behave as VBA 7 in Microsoft 365 does, for everything that can run without the
operating system. This page says what is supported, what is known to differ, and what is refused.

## Conformance status

<!--@include: ../_generated/corpus-status.md-->

The [conformance corpus](./conformance) is a set of macros whose output was captured from Excel
through its documented COM automation; each case must match exactly. The runtime is checked
separately against about 3,450 values captured from Excel (conversions, `Format`, dates, string
and financial functions).

## The language

Supported, following [MS-VBAL]:

- **Modules**: standard, class, document and form modules; `Option Explicit`, `Option Base`,
  `Option Compare Binary|Text`, `Option Private Module`; module attributes (`VB_Name`,
  `VB_PredeclaredId`, `VB_UserMemId` for default members and `For Each`).
  `Array` follows `Option Base`; `VBA.Array` is always zero-based.
- **Declarations**: `Dim`, `Static`, `Private`, `Public`, `Global`, `Const`, `Type`, `Enum`,
  `Def*`, fixed-length strings, fixed and dynamic arrays of up to 60 dimensions, `As New`,
  `WithEvents`, `Event`, `Implements`.
- **Procedures**: `Sub`, `Function`, `Property Get/Let/Set`, `Static` procedures, `Optional`
  parameters with defaults, `ParamArray`, `ByRef` and `ByVal` with VBA's aliasing rules, named
  arguments, `Friend`.
- **Statements**: `If`, `Select Case`, `For`, `For Each`, `Do ... Loop`, `While ... Wend`,
  `With`, `Exit`, `GoTo`, `GoSub ... Return`, `On ... GoTo/GoSub`, line numbers and labels,
  `ReDim [Preserve]`, `Erase`, `LSet`, `RSet`, `Mid` and `MidB` assignment, `Let`, `Set`, `Call`,
  `RaiseEvent`, `End`, `Stop`, `Debug.Print`, `Debug.Assert`.
- **Error handling**: `On Error GoTo`, `On Error Resume Next`, `On Error GoTo 0/-1`, `Resume`,
  `Resume Next`, `Resume label`, `Err` with all its members, `Erl`, `Error`, `CVErr`.
- **Types**: Byte, Integer, Long, LongLong, Single, Double, Currency, Decimal, Date, String,
  Boolean, Variant, Object, Error, user-defined types and arrays, with exact Currency and
  Decimal arithmetic.
- **Classes**: instances, `Class_Initialize`, `Class_Terminate`, default members, `For Each`
  over an instance, `Implements` with interface views, events between classes, predeclared
  instances, `Is` and `TypeOf ... Is`.
- **Conditional compilation**: `#Const`, `#If`, `#ElseIf`, `#Else`, `#End If`.

## Known gaps

Behaviour that differs from Excel today. The list is generated from the interpreter's corpus
test, which expects exactly these cases to fail; when a gap closes, the case starts passing and
the test asks for its removal.

<!--@include: ../_generated/known-gaps.md-->

Also not covered:

- Odd-length binary strings are not represented separately from ordinary UTF-16 strings.
  A one-dimensional Byte array passed to `StrConv` with `vbUnicode` preserves its exact
  length, including any trailing NUL bytes, using the existing Windows-1252 mappings.
  The supported modes reject mixed casing and byte-conversion flags (error 5) and arrays
  other than one-dimensional Byte arrays (error 13).
  On ordinary strings, `MidB` assignment preserves byte offsets; the `LeftB`, `RightB`, and
  `MidB` functions still round slices to whole UTF-16 code units.
  Like desktop Excel, the byte slice functions coerce the required Long size or start before
  handling the String operand. With a valid Long argument, a Null String operand propagates
  as Null in the Variant form and raises error 94 in the `$` form. For non-Null `MidB` text,
  a start less than 1 raises error 5 before the optional length is converted.

- UserForms are not drawn; form modules run as code, and showing a form is the host's job.
- p-code and the performance cache in Office files are never read: only source runs.
- There is no debugger: `Stop` halts the run, and `Debug.Assert` reports to the debug sink.
- `DoEvents` yields to the host's event loop and returns 0.
- Date literals and conversions were observed on one machine configuration (en-US, a
  `yyyy-MM-dd` short date); other regional settings are supported through `VbaLocale` but less
  tested.
- Visio's Macros dialog rules have not been observed; `listProcedures` uses the generic rules for
  it.

### Priority for parity work

| Area                        | Limit today                                                                                                                                                                               | What to verify next                                                                                                                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Binary strings              | The string value stores UTF-16 code units, not an independent byte count.                                                                                                                 | Capture odd-length `ChrB`, `LenB`, `LeftB`, `RightB`, `MidB`, `InStrB` and `StrConv` combinations against Excel. Agree on a byte-length representation both executors can carry before changing shared values. |
| Date and numeric conversion | Two micro-probes remain marked as expected differences: a constant-folded date expression at a half-second boundary and `CDbl("0E308")`. The separate macro corpus has no known failures. | Compare constant folding and scientific notation across Office builds. Derive a general rule rather than special-casing a captured number.                                                                     |
| Regional settings           | The corpus uses en-US and an ISO short date. ANSI byte conversions are not a general Windows code-page layer, and East Asian width/kana conversions raise an error.                       | Compare captures from representative date formats and code pages; document each added locale with expected outputs and tests.                                                                                  |
| Forms and document objects  | The interpreter executes the language and binds host objects; it does not draw UserForms or implement Word, Excel, PowerPoint or Visio object models.                                     | Use host-side conformance fixtures for form lifecycle, Office document events and common read/write object members. Keep the language engine format-neutral.                                                   |
| Interactive execution       | `DoEvents` yields to the host and returns 0. No debugger is exposed.                                                                                                                      | Define an opt-in host API with bounded scheduling, explicit pause/step/resume behaviour and deterministic tests.                                                                                               |
| Macro discovery             | Visio uses generic rules for listing procedures.                                                                                                                                          | Compare benign representative projects with the Visio Macros dialog and record rules before implementing them.                                                                                                 |

Sandbox refusals and source-only execution are security boundaries, not parity work.

## What is refused

Anything that would leave the sandbox raises an honest run-time error instead of pretending to
work: `Declare`d DLL calls (445), `CreateObject` of anything but the built-in `Scripting.Dictionary`,
`Scripting.FileSystemObject` and `VBScript.RegExp` or a class the platform provides, and `GetObject` (429),
`Shell`, `SendKeys` and `AppActivate` (445), every file statement and function unless the
[platform](./platforms) has files (445), the registry settings functions
(445), and `MsgBox` or `InputBox` when the host gave no UI (445). The table and an example are on
the [security page](./security#what-is-refused).

## Library functions

A `$` suffix selects the String-returning form when VBA defines one (for example `Left$` or
`VBA.Left$`). Without the suffix, `Left(Null, 2)` returns Null; `Left$(Null, 2)` raises error 94.

In desktop Excel, `InStrRev` and `StrComp` use the module comparison mode when `Compare`
is omitted; an explicit numeric `-1` is not the same as omission. `InStrRev` coerces
typed arguments from right to left before checking the numeric options. A null string
argument raises error 94, and an Error value raises error 13. `StrComp` first
coerces the supplied comparison mode and then both string operands from left to right.
An Error value in either operand raises error 13, even if the other is Null. If both
operands coerce successfully and one is Null, it returns Null. With an empty string it
compares lengths without collation, except that database comparison (`2`) raises error 5.
For two nonempty strings, explicit binary (`0`) and text (`1`) comparisons are supported;
additional numeric modes and locale IDs are not implemented.

Desktop Excel `Replace` coerces its typed arguments from right to left before checking the
numeric options. It rejects explicit `Compare = -1`, even though omission honors the current
module mode. Null and Error string operands raise errors 94 and 13 respectively.

In desktop Excel, `Join` and `Filter` accept allocated one-dimensional String and Variant arrays.
Other array shapes or element types raise error 5 for `Join` and 13 for `Filter`. An unallocated
input gives an empty String from `Join` or an unallocated String array from `Filter`.
`Filter(Array(), "x")` has no bounds (error 9), while no matches in a nonempty valid array
gives bounds 0 to -1, as does filtering the allocated empty array from `Split("")`.

`FormatNumber`, `FormatCurrency` and `FormatPercent` coerce optional arguments to Long from
right to left before checking their ranges and formatting the expression. The leading-digit,
parentheses and digit-grouping options accept `-2` (default), `-1` (true) and `0` (false);
other values raise error 5. A Null or Empty expression returns an empty String only after those
checks pass.

`DateAdd`, `DateDiff` and `DatePart` require a text interval. Passing a Variant/Error as the
interval raises type mismatch (error 13), even if a date argument is Null. Explicitly converting
that Error with `CStr` produces text instead and follows the usual interval validation.

For `FV`, `PV`, `Pmt`, `NPer`, `Rate`, `IPmt` and `PPmt`, the optional payment timing is
converted to a signed 16-bit Integer before selecting the end of a period (zero) or the beginning
(nonzero). Fractions round to the nearest Integer, with ties to even. An out-of-range value raises
overflow (error 6).

`Val` checks the precision and range implied by decimal suffixes before returning a Double.
Integer (`%`), Long (`&`) and LongLong (`^`) suffixes reject fractional values; Currency (`@`)
accepts up to four decimal places. An implicit Error value raises type mismatch rather than
being formatted as text. The locale-independent decimal point and radix rules are unchanged.
Some zero values with a large written exponent still differ from Excel.

`Partition` accepts signed 64-bit ranges, using exact arithmetic for integral inputs and rounding
fractional inputs half to even. It preserves desktop Excel's overflow error for oversized
floating inputs, and the signed display arithmetic used at the limits of the range.

The standard `Strings`, `DateTime`, `Conversion`, `Math`, `Financial`, and `Information` modules qualify their own supported procedures. The `Constants` module qualifies its text values and `vbObjectError`, not the predefined enum members. The `Interaction` qualifier supports `Choose`, `IIf`, `Partition` and `Switch`; host-dependent operations are unchanged.
For example, `VBA.Strings.Chr$(65)`, `DateTime.DateSerial(2026, 1, 1)`, and
`VBA.Conversion.Hex$(255)` are valid. A module qualifier does not expose other modules' functions.
This adds no clock-setting capability or support for switching calendars.

In captured Excel 16.0 results, `String` and `String$` coerce numeric character codes to a
signed Integer and use its low ANSI byte. A Null repeat count raises error 94; only the
Variant-returning `String` accepts a Null character and returns Null.

Every function of VBA's library the binder knows, read from the source
(`LIBRARY_FUNCTIONS` in `vba-interpreter/semantic`). Optional parameters are in brackets.

<table>
	<thead>
		<tr><th>Function</th><th>Parameters</th><th>Returns</th><th>Notes</th></tr>
	</thead>
	<tbody>
		<tr v-for="f in data.functions" :key="f.name">
			<td><code>{{ f.name }}</code></td>
			<td>{{ f.params }}</td>
			<td>{{ f.returns }}</td>
			<td>{{ f.notes }}</td>
		</tr>
	</tbody>
</table>

## Library constants

{{ data.constants.length }} constants: <code v-for="c in data.constants" :key="c" style="margin-right: 0.4em">{{ c }}</code>

## Next

[The glossary](./glossary) explains the VBA and library terms used across this site.
