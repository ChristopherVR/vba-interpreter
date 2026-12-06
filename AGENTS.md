# AGENTS.md

Guidance for coding agents working in this repository. `CLAUDE.md` only imports this file.

## What this package is
`vba-interpreter` is a format-neutral VBA language library: the [MS-VBAL] lexer and parser
(`vba-interpreter/lang`), the runtime with VBA's value types, coercions, operators, error model,
standard library and host object protocol (`vba-interpreter/runtime`), and a tree-walking
interpreter. It knows nothing about Office file formats: reading `vbaProject.bin` lives in
`@christophervr/ole2`, and object models (Excel `Range`, Word `Document`, ...) are supplied by the
host through the host object protocol (in the `ooxml` repository). The private `vba-to-js` compiler
builds on the same `lang` and `runtime` subpaths, so their APIs are shared contracts.

## Architecture
The layers (`lang`, `runtime`, `semantic`, `exec`, `interp`, `conformance`), the main classes, the
path from source to execution and where to add a statement or library function are described in
`docs/architecture.md`; `bun run check:layers` enforces the layering.

## Rules
- Clean room: only [MS-VBAL], [MS-OVBA], Microsoft's public VBA language and library reference, and
  observable output of real Office through its documented COM automation. Never disassemble,
  decompile, debug or hook Office or VBE binaries, never decode p-code, never copy code from other
  VBA implementations or name them.
- All source text is untrusted: bound every loop, allocation, recursion and output size through an
  explicit limits object with safe defaults; fail with typed errors, never hang. Add a bounds test
  for each defect class guarded against.
- No `eval`, `new Function`, network or file system access in library code.
- Unsupported behaviour raises the VBA runtime error a user would recognise, never a silent no-op.
- TypeScript strict (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), extensionless
  relative imports, tests next to the code, modules under ~300 lines, no em-dashes (U+2014).
- Each public subpath is an entry in `tsdown.config.mjs` and `package.json` `exports`; the package
  smoke test imports every one.

## Commands
```bash
bun install
bun install --cwd docs   # the typecheck also covers the docs theme and examples
bun run typecheck
bun run test
bun run build
bun run test:package
bun run fmt
```

## Releasing
Conventional Commits. A release bumps `package.json`, commits `chore(release): <version>`, and
pushes the tag `v<version>`; `.github/workflows/release.yml` publishes with npm trusted publishing
and provenance. Never publish by hand after the first release, and never publish fixtures.
