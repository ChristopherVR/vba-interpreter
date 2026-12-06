# Getting started

## Install

```sh
npm install vba-interpreter
```

The package is ESM only, has no dependencies and runs in Node 22 or later, Bun and modern
browsers (in a page or a Worker). TypeScript types are included.

## List the macros of a module

`parseModule` turns source text into a syntax tree and diagnostics; `listProcedures` says what
the Macros dialog would show and what runs without a click.

::: code-group
<<< @/examples/quick-parse.ts [quick-parse.ts]
<<< @/examples/quick-parse.output.txt [output]
:::

## Run a macro

`createInterpreter` takes the project's modules, the host objects the code may reach, and the
session (where `Debug.Print` and `MsgBox` go). `run` resolves when the macro finishes, fails or
hits a limit; it never throws for VBA errors.

::: code-group
<<< @/examples/quick-run.ts [quick-run.ts]
<<< @/examples/quick-run.output.txt [output]
:::

Notes on the example:

- Module source uses CRLF line ends, as VBA stores it. LF also parses.
- `hostClass` builds a host object from a table of members; names are case-insensitive. The
  [host object guide](./host-objects) covers the protocol in full.
- `Debug.Print` writes one line per call, laid out with VBA's print zones (numbers get a leading
  sign space and a trailing space).
- `limits.maxMillis` caps the wall-clock time of each run; every limit has a safe default.

## Where next

- [Parsing VBA](./parsing): diagnostics, conditional compilation, dates, highlighting, macro rules.
- [Running macros](./running): results, errors, module state, events.
- [Writing a host object model](./host-objects): a worked spreadsheet example.
- [Limits, cancellation and security](./security): before running untrusted macros.
