# Release notes

| Version              | Date       | Highlights                                                                                 |
| -------------------- | ---------- | ------------------------------------------------------------------------------------------ |
| [0.2.148](./0.2.148) | 2027-01-03 | `Round(-0.5)` and constant products of a zero give `-0`, as in Excel.                      |
| [0.2.147](./0.2.147) | 2027-01-02 | A local declared after a member of its name was used is a compile error.                   |
| [0.2.146](./0.2.146) | 2027-01-02 | Undeclared variables with type characters, and loop counters beside a host object.         |
| [0.2.145](./0.2.145) | 2027-01-01 | Err takes a number, and Err.Number leaves the description alone.                           |
| [0.2.144](./0.2.144) | 2027-01-01 | Errors in the procedures that CallByName calls.                                            |
| [0.2.143](./0.2.143) | 2027-01-01 | Public variables and procedures that have the name of a class.                              |
| [0.2.142](./0.2.142) | 2027-01-01 | Resume Next leaves a loop on one line; error 76 for a missing folder.                      |
| [0.2.141](./0.2.141) | 2027-01-01 | A day that the month does not have is read as the year, as in Excel.                       |
| [0.2.140](./0.2.140) | 2027-01-01 | `CVar` of an object gives its value where one is needed.                                   |
| [0.2.139](./0.2.139) | 2026-12-31 | `CVar` keeps an object; text functions refuse error values.                                |
| [0.2.138](./0.2.138) | 2026-12-31 | `Input #` reads dates, Booleans and `#` fields as Excel does.                              |
| [0.2.137](./0.2.137) | 2026-12-31 | Whole numbers overflow where they do in Excel; key constants are Integers.                 |
| [0.2.136](./0.2.136) | 2026-12-31 | TypeOf is False for a value that is no object; DoEvents no longer waits for a timer.       |
| [0.2.134](./0.2.134) | 2026-12-24 | Faster loops, calls, arrays and Collections; corrected documentation.                      |
| [0.2.131](./0.2.131) | 2026-12-24 | Evaluation order, late binding and object lifetimes measured in Excel.                     |
| [0.2.130](./0.2.130) | 2026-12-24 | Calls back after an await, dispose during a run, Err help topics, LSet of records.         |
| [0.2.127](./0.2.127) | 2026-12-23 | Matches more Office output, Mid order, array types, memory with asynchronous hosts.        |
| [0.2.119](./0.2.119) | 2026-12-22 | No hangs or late code with asynchronous hosts, With blocks, late-bound ByRef fields.       |
| [0.2.118](./0.2.118) | 2026-12-22 | Class_Terminate for objects in arrays and records, ByRef argument types, no negative zero. |
| [0.2.117](./0.2.117) | 2026-12-22 | Console streams, LSet of same-type records, object lifetimes in loops and array fields.    |
| [0.2.116](./0.2.116) | 2026-12-22 | Compared with Microsoft's reference: comparisons, files, compile errors, limits.           |
| [0.2.115](./0.2.115) | 2026-12-22 | English and localized day names in East Asian Format; Turkish comparison.                  |
| [0.2.114](./0.2.114) | 2026-12-22 | Named default arguments, async default members, forms as objects, paused debugging.        |
| [0.2.106](./0.2.106) | 2026-12-22 | Form modules, debugger watches, host Declare and Shell, more library and compile errors.   |
| [0.2.2](./0.2.2)     | 2026-12-06 | Let of objects reads a default member once; As New Let; one shared path.                   |
| [0.2.1](./0.2.1)     | 2026-12-06 | Statement spans, Collections release their items, RegExp bitmap cap.                       |
| [0.2.0](./0.2.0)     | 2026-12-06 | Platforms: files, Environ, Dictionary, RegExp, FileSystemObject; Node and browser.         |
| [0.1.1](./0.1.1)     | 2026-12-06 | End runs no Class_Terminate; no unhandled rejections; shared Terminate loop.               |
| [0.1.0](./0.1.0)     | 2026-12-06 | First release: parser, runtime, semantic layer and interpreter.                            |

Every push to `main` that passes CI is released, so many versions between these have only the list of
changes on [GitHub](https://github.com/ChristopherVR/vba-interpreter/releases).

Versions follow semantic versioning; while the major version is 0, a minor release may change the
API. The npm package is published from a version tag by CI, with provenance.
