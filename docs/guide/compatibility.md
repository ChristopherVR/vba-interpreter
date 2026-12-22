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
separately against 6,056 values captured from Excel (conversions, `Format`, dates, string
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
- **Classes**: instances, `Class_Initialize`, `Class_Terminate` when the last reference goes (in
  a variable, an array, a record, a Collection or a Dictionary), default members, `For Each`
  over an instance, `Implements` with interface views, events between classes, predeclared
  instances, `Is` and `TypeOf ... Is`.
- **Conditional compilation**: `#Const`, `#If`, `#ElseIf`, `#Else`, `#End If`.

## Known gaps

Behaviour that differs from Excel today. The list is generated from the interpreter's corpus
test, which expects exactly these cases to fail; when a gap closes, the case starts passing and
the test asks for its removal.

<!--@include: ../_generated/known-gaps.md-->

Also not covered:

- UserForms are not drawn; [form modules run as objects](./host-objects#form-modules), and drawing
  and showing a form is the host's job.
- p-code and the performance cache in Office files are never read: only source runs.
- The [interactive debugger](./running#interactive-debugging) belongs to this interpreter. An executor
  that has one of its own says so with `supportsDebugger`.
- `DoEvents` yields to the host's event loop and returns 0.
- The Excel capture suite uses en-US and an ISO short date. Additional
  [regional profiles](./session#regional-settings) are tested against Windows data; the Chinese
  and Korean ones only against published copies of it.
  Captures from Office under these settings are still needed. `CStr(True)` stays "True" in every
  profile, and text comparison follows a locale ID only for the dotless i of Turkish and
  Azerbaijani; every other one shares the same rules.
- A regular expression whose group refers back to itself inside a repetition (`(a\1)+`) raises 445:
  Microsoft documents how JScript departs from ECMA-262, but not how VBScript matches this.
- `LSet` between two different user-defined types that hold references (a variable-length String, a
  Variant, an object, a dynamic array) raises 445, as it would copy pointers. Between variables of
  the same type it copies the values as an assignment does; Office copies the pointers, so there
  the two records share what they hold, which it can crash on later.
- Some mistakes the editor reports are left to run time, because the public reference does not
  settle them: a type name nothing declares (a host may supply it), `Declare` without `PtrSafe`,
  redefining a built-in `#Const` such as `Mac`, and using a variable above its `Dim`.
- `Format` uses format strings longer than the documented 257 characters in full, as Excel does.
- `Err.HelpFile` and `Err.HelpContext` stay empty for Visual Basic's own errors.
- `FileSystemObject.GetStandardStream` raises 445 unless the
  [platform](./platforms#standard-streams) has a console.
- Visio's Macros dialog has not been observed. `listProcedures` uses the generic rules for it,
  which agree with what [Microsoft documents](https://learn.microsoft.com/en-us/previous-versions/office/developer/office-xp/aa201751%28v=office.10%29):
  public procedures of modules and `ThisDocument` that take no arguments. How Visio treats `Optional`
  parameters, `Friend` and `Option Private Module` is not documented.

### Priority for parity work

| Area                       | Limit today                                                                                                                                                                                       | What to verify next                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Binary strings             | Host values, dictionary keys and fixed-length assignments have byte-level tests. JavaScript text alone loses the trailing byte.                                                                   | Check transports between the worker and host, including odd bytes in arrays, and compare results with native applications.                                   |
| Numeric precision          | Typed Double arithmetic preserves intermediate precision within supported expressions.                                                                                                            | Check other Office builds and rounding inside mathematical functions.                                                                                        |
| Regional settings          | English, French, German, Japanese, Chinese and Korean profiles cover date, number, currency and week settings, with Japanese eras and the Hijri calendar. Seven Windows code pages are available. | Compare Chinese, Korean and Japanese Office installations for regional defaults, character and file behavior.                                                |
| Forms and document objects | The interpreter runs form modules as objects and binds host objects; it does not draw UserForms or implement Word, Excel, PowerPoint or Visio object models.                                      | Use host-side conformance fixtures for form lifecycle, Office document events and common read/write object members. Keep the language engine format-neutral. |
| Interactive execution      | Trusted hosts can pause, step, evaluate expressions and edit variables in the interpreter. Synchronous storage reads may require a deferred pause.                                                | Verify editor integration and parity of breakpoint locations in other executors.                                                                             |
| Macro discovery            | Visio uses generic rules for listing procedures.                                                                                                                                                  | Compare benign representative projects with the Visio Macros dialog and record rules before implementing them.                                               |

Sandbox refusals and source-only execution are security boundaries, not parity work.

## What is refused

Anything that would leave the sandbox raises an honest run-time error instead of pretending to
work: `Declare`d DLL calls, `Shell`, `SendKeys` and `AppActivate` (445) unless the
[platform](./platforms#declared-procedures-and-programs) has a function for them; `CreateObject` of
anything but the built-in `Scripting.Dictionary`, `Scripting.FileSystemObject` and `VBScript.RegExp`
or a class the platform provides, and `GetObject` (429); every file statement and function unless the
platform has files, and the registry settings functions unless it has settings (445); and `MsgBox`
or `InputBox` when the host gave no UI (445). The table and an example are on
the [security page](./security#what-is-refused).

## Double arithmetic

In desktop Excel 16.0.20625 on 64-bit Windows, typed Double arithmetic can
retain 64 significant binary digits between operations. The interpreter
uses this precision for chains of `+`, `-`, `*` and `/` with Double results.
Operands may include typed variables, numeric constants, array elements
and Double-returning calls. Byte, Integer, Long and Single operands can
participate in a Double operation. Integer arithmetic still checks overflow
at the integer operation.

For example, with `a` declared as Double and set to `9007199254740992#`,
`(a + 1#) - a` gives 1. Assigning `a + 1#` to a second Double variable
before the subtraction gives 0. A ByVal Double argument, a function result
or an explicit `CDbl` conversion also rounds to Double. A Variant operand
breaks the chain. Comparisons use the rounded values.

The bare built-ins `Abs`, `Fix` and `Int` can work on an intermediate value.
With `a = 1#`, `Int(a - 1E-18)` gives 0 while `VBA.Int(a - 1E-18)` gives 1.
Explicit library qualification passes the argument through a Double store.
These observations and the arithmetic-only VBA probes are in
`src/interp/double-expression.test.ts`.

### Currency and Double

On the same Excel build, typed division involving Currency and typed
multiplication by a Double or Single widen the scaled Currency directly.
For example, with `m` declared as Currency and set to `0.1@`,
`(m * 1#) - CDbl(m)` gives `-5.54975987041018E-18`. A Variant holding
the same Currency rounds through a Double during multiplication.

When the destination is Currency, a typed Double computation can round
directly to four decimal places. This includes typed assignments, arguments
to early-bound procedures, bare `CCur` and the Double operand of Currency
addition or subtraction. With a Currency `u = 0.0001@`, `CCur(u / 2#)`
gives zero. Both `VBA.CCur(u / 2#)` and `CCur(CDbl(u / 2#))` give
`0.0001`. The qualified `VBA.CDbl` also has a separate rounding step
when converting large scaled Currency values.

`src/interp/currency-expression.test.ts` records the expressions and
observed result types, strings and errors. Its controls for `Sqr`,
`Exp`, `Log`, trigonometric functions and exponentiation are consistent
with Double stores at their boundaries. Rounding inside these functions,
other Office builds and late-bound parameter conversions still need
independent checks.

## Binary strings

VBA can store an odd number of bytes in a String. For example, `Len(ChrB(65))` is 0,
`LenB(ChrB(65))` is 1 and `AscB(ChrB(65))` returns the Byte 65. Concatenating
`ChrB(65) & ChrB(0)` produces the single character "A". The byte functions
`LeftB`, `RightB`, `MidB` and `InStrB` use exact byte positions even when a
slice or match starts inside a UTF-16 unit.

The required Long length or start is converted before the String operand.
With a valid Long argument, a Null String propagates as Null in the Variant
form and raises error 94 in the `$` form. For non-Null `MidB` text, a start
less than 1 raises error 5 before the optional length is converted.

`StrConv` uses the [selected ANSI code page](./session#ansi-code-pages) for
`vbFromUnicode` and `vbUnicode` (Windows-1252 by default), preserving the
byte count and trailing NUL bytes. Mixed casing and byte-conversion flags
raise error 5, and arrays other than one-dimensional Byte arrays raise error 13.
[Explicit LocaleID](./session#strconv-locale-overrides) supports Japanese kana and
width and byte conversions for Japanese, Chinese and Korean text.

Assigning to a fixed-length `String * n` variable, array element or record field
uses whole characters and pads with spaces. `MidB` can then replace individual
bytes. `LSet` and `RSet` align whole characters and leave any unmatched byte
in the **destination** untouched. Hosts can use `alignString(target, source, side, env)`
from `vba-interpreter/runtime`, where `side` is `'left'` or `'right'`.

In a `Scripting.Dictionary`, binary comparison distinguishes keys by every byte.
`HashVal` and compare modes 1 and 2 use complete characters. `Keys` and `Items`
retain the original bytes. A lookup with `Empty` matches zero, the empty string
or any one-byte string. The most recently added or renamed match wins.

These results were checked in a blank workbook in desktop Excel 16.0.20625.
The VBA functions in `src/interp/binary-storage.test.ts` return hexadecimal
text to preserve embedded zeros across the automation boundary.

When writing a host, keep the whole `VStr` value to preserve an odd final
byte. Its `v` field holds complete UTF-16 units. Its optional `tailByte` field
holds the last byte, including zero when present. Use `strToBytes(value)`
to get a VBA Byte array and `letAs(VT.String, array)` to convert it back.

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
a locale ID compares as text, with the dotless i of Turkish and Azerbaijani, and any other number
raises error 5.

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

For an all-zero decimal mantissa, Excel 16.0 uses the written exponent minus the number of
fractional digits. In floating conversions such as `CDbl` and unsuffixed `Val`, an effective
exponent from 256 through 308 yields 2⁻⁷⁶⁷ with the sign of the text. From −350 through −256 the
magnitude is 2¹⁰²⁵ times ten raised to the effective exponent. Smaller exponents yield zero.
The integer and fixed-point conversions retain a zero mantissa and their own range checks.

For literal Double arithmetic with `+`, `-`, `*` and `/`, the interpreter preserves 64 binary
digits between operations. This matters at half-second boundaries. Excel and the interpreter
return 10 for `Second(CDate(0.5 / 86400 + 10 / 86400))`. Storing each quotient in a Double
variable first rounds the two terms separately and gives 11.

`Partition` accepts signed 64-bit ranges, using exact arithmetic for integral inputs and rounding
fractional inputs half to even. It preserves desktop Excel's overflow error for oversized
floating inputs, and the signed display arithmetic used at the limits of the range.

The standard `Strings`, `DateTime`, `Conversion`, `Math`, `Financial`, and `Information` modules qualify their own supported procedures. The `Constants` module qualifies its text values and `vbObjectError`, not the predefined enum members. The `Interaction` qualifier covers its functions too; what they need from the host is unchanged.
For example, `VBA.Strings.Chr$(65)`, `DateTime.DateSerial(2026, 1, 1)`, and
`VBA.Conversion.Hex$(255)` are valid. A module qualifier does not expose other modules' functions.
`Date = d` and `Time = t` shift the clock the program sees, never the machine's, and `Calendar`
switches between Gregorian and Hijri.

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
