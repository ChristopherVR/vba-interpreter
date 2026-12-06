# Contributing

Issues and pull requests are welcome at
[github.com/ChristopherVR/vba-interpreter](https://github.com/ChristopherVR/vba-interpreter).

## Set up

```sh
git clone https://github.com/ChristopherVR/vba-interpreter.git
cd vba-interpreter
bun install
bun install --cwd docs
```

| Command                | What it does                                                                |
| ---------------------- | --------------------------------------------------------------------------- |
| `bun run typecheck`    | Strict TypeScript over the library and the documentation's examples.        |
| `bun run check:layers` | Checks that each layer imports only the layers below it, with no cycles.    |
| `bun run test`         | Unit tests, the conformance corpus and every documentation example.         |
| `bun run build`        | Builds `dist/` with tsdown.                                                 |
| `bun run test:package` | Packs the package, installs it in a clean folder and imports every subpath. |
| `bun run bench`        | Benchmarks CPU-heavy macros and host calls.                                 |
| `bun run docs:dev`     | Serves this site with live reload.                                          |
| `bun run docs:build`   | Builds the site, failing on dead links.                                     |
| `bun run docs:preview` | Serves the built site (add `-- --port 8292` for another port).              |

## Rules

- **Clean room.** Behaviour comes from [MS-VBAL], [MS-OVBA], Microsoft's public VBA language and
  library reference, and the observable output of real Office through its documented COM
  automation. Never disassemble, decompile, debug or hook Office binaries, never decode p-code,
  and never copy code from other VBA implementations.
- **Untrusted input.** Bound every loop, allocation and recursion through an explicit limit with
  a safe default; fail with a typed error, never hang. Add a bounds test for each kind of input
  you guard against.
- **No `eval`, `new Function`, network or file system** in library code.
- **Honest errors.** Unsupported behaviour raises the VBA error a user would recognise, never a
  silent no-op.
- **Style.** TypeScript strict, tests next to the code, modules under about 300 lines,
  Conventional Commits. Format with `bun run fmt`.

## Where things go

[Architecture](./architecture#where-to-add-things) says where to add a library function, a
statement, an expression kind or a compile error. A behaviour that needs pinning down gets a
[conformance case](./guide/conformance#adding-a-case) captured from Excel.

## Documentation

The site is VitePress in `docs/`, with its own tooling package (`docs/package.json`). Pages are
Markdown in `docs/guide/`; the API reference is generated from the TSDoc comments of the public
subpaths, so document an export where it is declared.

Code on the site is never pasted into a page: every example is a file in `docs/examples/` that
the tests run, included with a snippet import (`<<< @/examples/name.ts`), with its expected
output next to it in `name.output.txt`. A change that breaks an example fails `bun run test`.
`docs/examples/pages.test.ts` rejects TypeScript or VBA code blocks written inline in a page and
checks the README's examples and figures.

[MS-VBAL]: https://learn.microsoft.com/openspecs/microsoft_general_purpose_programming_languages/ms-vbal/d5418146-0bd2-45eb-9c7a-fd9502722c74
[MS-OVBA]: https://learn.microsoft.com/openspecs/office_file_formats/ms-ovba/575462ba-bf67-4190-9fac-c275523c75fc
