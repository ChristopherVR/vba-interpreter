# vba-interpreter

[![npm](https://img.shields.io/npm/v/vba-interpreter)](https://www.npmjs.com/package/vba-interpreter)
[![CI](https://github.com/ChristopherVR/vba-interpreter/actions/workflows/ci.yml/badge.svg)](https://github.com/ChristopherVR/vba-interpreter/actions/workflows/ci.yml)
[![Docs](https://github.com/ChristopherVR/vba-interpreter/actions/workflows/docs.yml/badge.svg)](https://christophervr.github.io/vba-interpreter/)

A sandboxed VBA (Visual Basic for Applications) language library in TypeScript: the [MS-VBAL]
parser, VBA's runtime and standard library, and an interpreter that runs macro source without
`eval`, inside limits you set. Use it to inspect the macros in a document before anyone trusts
it, to build editor features, or to run macros against your own object model, in a page, a Worker
or Node.

- **No code generation.** Source is parsed and interpreted; there is no `eval` or `new Function`.
- **No ambient authority.** The library never touches the network, the file system or the
  environment. Macros reach only the objects you pass in.
- **Bounded.** Steps, wall-clock time, call depth, strings, arrays and collections are limited,
  with safe defaults, and runs can be cancelled.
- **Checked against Excel.** Behaviour is pinned down by macros and values captured from real
  Excel through its documented COM automation.

**[Documentation](https://christophervr.github.io/vba-interpreter/)** | [Getting started](https://christophervr.github.io/vba-interpreter/guide/getting-started) |
[API reference](https://christophervr.github.io/vba-interpreter/api/) | [Compatibility](https://christophervr.github.io/vba-interpreter/guide/compatibility)

## Install

```sh
npm install vba-interpreter
```

ESM only, no dependencies, TypeScript types included. Node 22 or later, Bun, and modern browsers.

## 30-second example

List the macros of a module, and which of them run without a click:

```ts
import { listProcedures, parseModule } from 'vba-interpreter/lang';

const source = [
	'Attribute VB_Name = "Module1"',
	'Sub Auto_Open()',
	'    MsgBox "Hello"',
	'End Sub',
	'',
	'Private Sub Helper()',
	'End Sub',
	'',
	'Function Twice(ByVal x As Long) As Long',
	'    Twice = x * 2',
	'End Function',
].join('\r\n');

const { module, diagnostics } = parseModule(source);
console.log(`diagnostics: ${diagnostics.length}`);

for (const p of listProcedures(module, { host: 'excel' })) {
	const flags = [
		p.isMacro ? 'macro' : '',
		p.autoExec ? `runs without a click: ${p.autoExec.kind}` : '',
	]
		.filter(Boolean)
		.join(', ');
	console.log(`${p.scope} ${p.kind} ${p.name}${flags ? ` (${flags})` : ''}`);
}
```

```text
diagnostics: 0
Public Sub Auto_Open (macro, runs without a click: auto-macro)
Private Sub Helper
Public Function Twice
```

Run a macro with a tiny host object and capture `Debug.Print`:

```ts
import { createInterpreter } from 'vba-interpreter';
import { hostClass, toStr, vStr, type Value } from 'vba-interpreter/runtime';

// A tiny host object: `Greeter.Name` is a read/write property.
const makeGreeter = hostClass<{ name: string }>({
	name: 'Greeter',
	members: {
		Name: {
			get: (state) => vStr(state.name),
			let: (state, _args, value: Value) => {
				state.name = toStr(value);
			},
		},
	},
});

const output: string[] = [];
const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Hello()',
				'    Greeter.Name = "VBA"',
				'    Debug.Print "Hello, " & Greeter.Name; 6 * 7',
				'End Sub',
			].join('\r\n'),
		},
	],
	globals: { Greeter: makeGreeter({ name: '' }) },
	session: { debug: { print: (line) => output.push(line) } },
	limits: { maxMillis: 2_000 },
});

const result = await program.run('Hello');
console.log(result.ok, output);
program.dispose();
```

```text
true ["Hello, VBA 42 "]
```

## Subpaths

| Import                     | What it holds                                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `vba-interpreter`          | `createInterpreter` and the executor contract types: the usual entry point.                                    |
| `vba-interpreter/lang`     | Lexer, conditional compilation, parser, syntax tree, procedure listing with auto-exec detection, highlighting. |
| `vba-interpreter/runtime`  | VBA's values, coercions, operators, `Err`, the standard library and the host object protocol.                  |
| `vba-interpreter/semantic` | Binds a project: symbols, scopes, static types, call sites and compile errors in the editor's wording.         |
| `vba-interpreter/exec`     | The executor contract (`VbaProgram`, `VbaRunResult`, limits) that every executor implements.                   |
| `vba-interpreter/interp`   | The tree-walking interpreter (`createInterpreter`, `Interpreter`).                                             |

## Security model

Macros in documents are untrusted code, and the library treats them that way:

- Every run is bounded by `maxSteps`, `maxMillis` and `maxCallDepth`, and every allocation by
  string, array and collection limits. A limit or a cancel stops the run at once; `On Error`
  cannot catch it. `run` never throws: it resolves to `{ ok, value, error, aborted }`.
- An `AbortSignal` cancels runs. For code that never yields, run it in a Worker and terminate the
  Worker; the [security guide](https://christophervr.github.io/vba-interpreter/guide/security) has a ready protocol.
- What would leave the sandbox fails with the error a VBA user recognises, naming what was
  refused: `Declare`d DLL calls and `Shell`, `SendKeys` and file I/O raise 445, `CreateObject`
  and `GetObject` raise 429, and `MsgBox` raises 445 unless the host supplies a UI.
- The parser bounds source length, tokens and nesting, so hostile input cannot exhaust it.

## Compatibility

The goal is VBA 7 as in Microsoft 365, for everything that can run without the operating system:
standard, class and document modules, every statement and data type (with exact Currency and
Decimal), classes with events and `Implements`, error handling, conditional compilation and the
standard library.

The conformance corpus is a set of macros whose output was captured from Excel through its
documented COM automation (`src/conformance/capture-excel.ps1`, which imports each case into a
new workbook and runs it with `Application.Run`). Today the interpreter matches Excel on
**161 of 172** cases; the [compatibility page](https://christophervr.github.io/vba-interpreter/guide/compatibility) lists the remaining
gaps and everything that is refused. The runtime is also checked against about 3,450 values
captured from Excel.

## Contributing

Issues and pull requests are welcome; see the [contributing guide](https://christophervr.github.io/vba-interpreter/contributing). The
documentation site is built from `docs/`, and every code example on it is a tested file.

## License

[Apache-2.0](LICENSE)

[MS-VBAL]: https://learn.microsoft.com/openspecs/microsoft_general_purpose_programming_languages/ms-vbal/d5418146-0bd2-45eb-9c7a-fd9502722c74
