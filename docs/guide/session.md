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

The runtime never reads the machine's locale. `locale` is a `VbaLocale`: decimal and grouping
symbols, list separator, date order and separators, short and long date and time formats, AM and
PM, currency symbol and placement, month and day names, and the collation tag used for
`Option Compare Text`. `makeLocale(overrides)` starts from `EN_US`.

It matters more than it may seem: `CDbl("1,5")` is 1.5 with a comma decimal and 15 with a comma
grouping symbol, exactly as in Office.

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
