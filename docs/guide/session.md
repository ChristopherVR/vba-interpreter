# Dialogs, output and locale

This page shows where a macro's `MsgBox`, `InputBox` and `Debug.Print` go, and how to set the
regional settings, clock and environment it sees.

Everything outside the program that VBA's library reads comes from the session, passed as
`options.session` to `createInterpreter`. Every field is optional and has a safe default.

| Field         | Used by                                                                           | Default                                |
| ------------- | --------------------------------------------------------------------------------- | -------------------------------------- |
| `ui`          | `MsgBox`, `InputBox`                                                              | none: both raise error 445             |
| `debug`       | `Debug.Print`, `Debug.Assert`                                                     | output is discarded                    |
| `locale`      | conversions, `Format`, `CStr`, dates, `Option Compare Text`                       | `EN_US`                                |
| `clock`       | `Now`, `Date`, `Time`, `Timer`                                                    | the real clock                         |
| `environ`     | `Environ(name)`                                                                   | no variables: every name reads as `""` |
| `projectName` | the default `Err.Source`                                                          | `VBAProject`                           |
| `platform`    | files, `Environ`, the clock and `CreateObject` classes ([Platforms](./platforms)) | the sandbox: none of them              |

::: code-group
<<< @/examples/session.ts [session.ts]
<<< @/examples/session.output.txt [output]
:::

## MsgBox and InputBox

`ui.msgBox(prompt, buttons, title)` returns the `VbMsgBoxResult` of the button pressed (1 OK,
2 Cancel, 6 Yes, 7 No, ...). `buttons` is the macro's `Buttons` argument as a number: the button
set, icon and default button added together (`vbYesNo + vbQuestion` is 36).
`ui.inputBox(prompt, title, defaultText)` returns the text entered, or `null` for Cancel (the
macro then sees `""`). Either may return a Promise, which is how a real dialog is shown: the
macro waits for the user, within its time limit.

Without a `ui`, both raise error 445 with a message naming the function, so a headless run fails
visibly instead of answering for the user.

## Debug.Print

`debug.print(text)` receives one call per printed line, laid out with VBA's print zones: `,`
moves to the next 14-column zone, `;` joins, numbers get a leading sign space and a trailing
space, and `Spc(n)` and `Tab(n)` work. `debug.assertFailed()` is called when `Debug.Assert`
fails. The [optional interpreter debugger](./running#interactive-debugging) then pauses.

## Regional settings

The runtime uses the `VbaLocale` passed in `session.locale`. It never reads the
machine's regional settings. Import a preset from `vba-interpreter/runtime` or
use `makeLocale(overrides)` to replace individual settings from `EN_US`. The
tag identifies the profile. Setting a tag alone keeps the other fields unchanged.

| Profile           | 4 March 2024 | 15:04:05      | Negative currency example | First week of the year         |
| ----------------- | ------------ | ------------- | ------------------------- | ------------------------------ |
| `EN_US` (default) | 3/4/2024     | 3:04:05 PM    | ($1,234.50)               | Contains 1 January             |
| `EN_AU`           | 4/03/2024    | 3:04:05 PM    | -$1,234.50                | Contains 1 January             |
| `EN_GB`           | 04/03/2024   | 15:04:05      | -£1,234.50                | At least four days in the year |
| `DE_DE`           | 04.03.2024   | 15:04:05      | -1.234,50 €               | At least four days in the year |
| `FR_FR`           | 04/03/2024   | 15:04:05      | -1 234,50 €               | At least four days in the year |
| `JA_JP`           | 2024/03/04   | 15:04:05      | -¥1,235                   | Contains 1 January             |
| `ZH_CN`           | 2024/3/4     | 15:04:05      | ¥-1,234.50                | Contains 1 January             |
| `ZH_TW`           | 2024/3/4     | 下午 03:04:05 | -NT$1,234.50              | Contains 1 January             |
| `KO_KR`           | 2024-03-04   | 오후 3:04:05  | -₩1,235                   | Contains 1 January             |

French digit groups use a narrow non-breaking space (U+202F). Numeric conversions
and formatting share the selected punctuation. `CDbl("1,5")` gives 1.5 in
`DE_DE` and 15 in `EN_US`. [DateValue](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/datevalue-function)
and `CDate` use the selected date order and accept full and abbreviated month names,
including `März` and `févr.`. Japanese supports Gregorian dates such as
`2024年3月4日`, numeric year/month/day and imperial eras: `令和6年3月4日`, `平成元年5月1日` and
`R6.3.4` are dates, and `Format(d, "ggge年m月d日")` writes one (`g`, `gg`, `ggg` for the era, `e`
and `ee` for its year). Chinese and Korean accept their own year, month and day marks.

In the Japanese, Chinese and Korean profiles `Format` keeps `ddd`, `dddd`, `mmm` and `mmmm` English
and has `aaa`, `aaaa` and `oooo` for the localized names: `Format(d, "yyyy/m/d(aaa)")` gives
`2024/3/5(火)`. In the other profiles those letters are text. The rule is documented for Japanese
systems; for Chinese and Korean it still needs a comparison with Office.

`Calendar = vbCalHijri` switches the date functions to the Hijri calendar. The session option
`utcOffset` gives the time zone's offset where the runtime needs one.

The optional `firstDay` and `firstWeek` fields use VBA numbering. Zero in a
[DatePart](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/datepart-function),
`DateDiff`, `Weekday` or `Format` week argument selects the regional setting.
Omitting those arguments keeps VBA's Sunday and 1 January defaults.
[WeekdayName](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/weekdayname-function)
uses the system day by default. That day is Monday in `EN_AU`, `EN_GB`, `DE_DE`,
`FR_FR` and `ZH_CN`; each preset's `firstDay` gives it.

The Australian, British, German, French and Japanese profiles use Windows NLS reference data obtained with
[CultureInfo](https://learn.microsoft.com/en-us/dotnet/api/system.globalization.cultureinfo.-ctor?view=netframework-4.8.1)
on .NET Framework with user overrides disabled. The reference probe in
`src/runtime/locale.test.ts` records the Windows version and examples.
The Chinese and Korean profiles were not probed. `src/runtime/east-asian-locales.test.ts` checks
their date and time patterns, AM/PM, names, currency format, digits and first weekday against
.NET Framework culture data published on npm, and their names against CLDR. Their
list separator, medium date, first week of the year and code page are not covered by that data, and
none of these profiles has been compared with Office itself.
Actual Office settings can vary. The profiles do not localize `CStr(True)` or change text
collation, and the only calendars are Gregorian and Hijri.

### ANSI code pages

Set `session.locale` to `makeLocale({ ansiCodePage: 1251 })` for Cyrillic text.
This field is independent of date and number formats. The
[single-byte Windows code pages](https://learn.microsoft.com/en-us/windows/win32/intl/code-page-identifiers)
available are 1250 for Central European, 1251 for Cyrillic and 1252 for Western
European text. `JA_JP` selects Windows-932, `ZH_CN` 936,
`ZH_TW` 950 and `KO_KR` 949. Other built-in profiles use 1252 unless overridden.
Selecting an encoding alone leaves date and number formats unchanged.
`WindowsCodePage` accepts all seven pages. `AnsiCodePage`, `ansiChar` and
`ansiCode` retain their single-byte contract.

On pages 932, 936, 949 and 950, [Asc](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/asc-function)
returns a signed Integer. For example, on page 932 `Asc("あ")` gives -32096 (hex 82A0).
[Chr](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/chr-function)
accepts that value and the unsigned code 33440. Two-byte codes must start
with a lead byte. For numeric [String](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/string-function)
arguments, only the low byte of the Integer is used. Use `String(2, "あ")`
to repeat a Japanese character. The [decoder requirement](#strconv-locale-overrides)
applies to all double-byte conversions.

The selected page applies to `Asc`, `Chr`, numeric character arguments to `String`,
[StrConv](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/strconv-function),
sequential file text, strings in `Get` and `Put` records, and ANSI TextStreams.
`Chr(163)` produces `Ł`, `Ј` or `£` on pages 1250, 1251 or 1252 respectively.
`AscW`, `ChrW`, Unicode TextStreams and raw byte transfers are unchanged.
For in-memory file seeds and host-side reads, see [file settings](./platforms#how-files-behave).

Encoding works one UTF-16 code unit at a time. A character without an exact
representation can become a best fit or `?`, so conversion can lose information.
The reference tests in `src/runtime/ansi-pages.test.ts` check all 65,536 units
and all 256 byte values against Windows
[WideCharToMultiByte](https://learn.microsoft.com/en-us/windows/win32/api/stringapiset/nf-stringapiset-widechartomultibyte)
and [MultiByteToWideChar](https://learn.microsoft.com/en-us/windows/win32/api/stringapiset/nf-stringapiset-multibytetowidechar).
The Windows-1252 results also agree with the existing Excel conversion fixture.
The additional single-byte pages have full Windows reference data and selected
Excel checks.

### StrConv locale overrides

The optional [LocaleID](https://learn.microsoft.com/en-us/openspecs/microsoft_general_purpose_programming_languages/ms-vbal/17afbc5b-e1c7-4717-bfe3-9ae938ef0736)
argument selects a conversion for that call only. Omitting it or using 0, 1024
or 2048 uses the session page. The runtime accepts both `strConv(s, mode, env)`
and `strConv(s, mode, localeID, env)`.

| Windows page | Explicit locale IDs                                                                 |
| ------------ | ----------------------------------------------------------------------------------- |
| 1250         | Czech 1029, Hungarian 1038, Polish 1045, Slovak 1051                                |
| 1251         | Bulgarian 1026, Russian 1049, Ukrainian 1058                                        |
| 1252         | German 1031, US English 1033, French 1036, UK English 2057, Australian English 3081 |
| 1252         | Dutch (Netherlands) 1043 and Dutch (Belgium) 2067                                   |
| 932          | Japanese 1041 (`&H411`) or neutral Japanese 17                                      |
| 936          | Simplified Chinese 4, mainland China 2052 or Singapore 4100                         |
| 949          | Korean 18 or South Korea 1042                                                       |
| 950          | Traditional Chinese in Taiwan 1028, Hong Kong 3076 or Macao 5124                    |

These four East Asian pages support `vbWide` and `vbNarrow` with case flags.
Only Japanese supports `vbKatakana` and `vbHiragana`. For example,
`StrConv("ｶﾞ", vbWide Or vbHiragana, 1041)` returns `が`. For Korean,
`StrConv("ㄱㅏ", vbWide, 1042)` returns `가`. Text passes through the selected
ANSI page before and after the transformation. Unrepresentable characters can
change or become question marks. `vbFromUnicode` and `vbUnicode` convert text
to and from packed bytes, preserving a final unmatched byte. Mixing a byte
flag with another flag, conflicting directions and unsupported IDs raise
error 5. An explicit override does not change session `Asc`, `Chr`, files or
regional formatting.

The host must provide a compatible `TextDecoder` for the requested page.
The labels for pages 932, 936, 949 and 950 are `shift_jis`, `gbk`, `euc-kr`
and `big5`, respectively. On first use each page builds a 256 KiB lookup,
adjusts differences from the Windows mapping and checks its contents.
An unavailable or incompatible decoder raises error 5. The mapping includes
Windows private-use ranges and Korean extension syllables.

The tests in `src/runtime/cp932.test.ts` and `src/runtime/cjk-pages.test.ts`
check all UTF-16 units and one- and two-byte inputs against public Windows
conversion APIs. The Japanese and Chinese/Korean conversion tests use
Excel 16.0.20625 results on an English installation with explicit LocaleIDs.
Comparisons with Office installations using those regional defaults are pending.

## Clock and time zone

`clock` returns the current instant as a JavaScript `Date`; VBA's date functions read it as local
time. A fixed clock makes `Now` and `Timer` reproducible in tests. The time zone used to turn
the instant into local time is the machine's; the runtime's `createSession` also accepts a
`utcOffset` function for hosts that build sessions themselves.

## Environment variables

`environ(name)` answers `Environ("NAME")`. The default exposes nothing; expose only what a
macro needs, since environment variables can carry user names, paths and tokens. `Environ(n)`
with a number lists nothing either.

## Next

[Values and the runtime](./values) explains how VBA values look from TypeScript.
