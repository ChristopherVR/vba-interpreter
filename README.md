# vba-interpreter

[![npm](https://img.shields.io/npm/v/vba-interpreter)](https://www.npmjs.com/package/vba-interpreter)
[![CI](https://github.com/ChristopherVR/vba-interpreter/actions/workflows/ci.yml/badge.svg)](https://github.com/ChristopherVR/vba-interpreter/actions/workflows/ci.yml)
[![Docs](https://github.com/ChristopherVR/vba-interpreter/actions/workflows/docs.yml/badge.svg)](https://christophervr.github.io/vba-interpreter/)

[![Run VBA macros without Office](https://raw.githubusercontent.com/ChristopherVR/vba-interpreter/main/.github/assets/home.png)](https://christophervr.github.io/vba-interpreter/)

Inspect and run VBA macros in a browser, Node.js or Bun without installing Office. You choose
which objects a macro can use and how long it can run.

[Try the invoice macro](https://christophervr.github.io/vba-interpreter/) in your browser.
Choose **Run** to see which item is over budget, then **Edit in playground** to change the
prices and run it again.

**[Documentation](https://christophervr.github.io/vba-interpreter/)** | [Your first macro](https://christophervr.github.io/vba-interpreter/guide/getting-started) |
[Playground](https://christophervr.github.io/vba-interpreter/playground) | [API reference](https://christophervr.github.io/vba-interpreter/api/)

## Install

```sh
npm install vba-interpreter
```

Node 22 or later, Bun and modern browsers. ESM, no dependencies, TypeScript types included.

## 30-second example

A macro that talks to an object you write in TypeScript, with its `Debug.Print` output collected:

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
console.log(result.status, output);
program.dispose();
```

```text
completed ["Hello, VBA 42 "]
```

## What you can do

| You want to                                  | You use                                                                                                                                                           |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Check a document's macros before trusting it | `listProcedures` flags code that runs on open, like `Auto_Open` ([guide](https://christophervr.github.io/vba-interpreter/guide/security#before-you-run-anything)) |
| Run macros against your own objects          | `createInterpreter` with host objects such as `Range` ([guide](https://christophervr.github.io/vba-interpreter/guide/host-objects))                               |
| Contain untrusted code                       | Step, time, memory and depth limits, cancelling, no file or network access ([guide](https://christophervr.github.io/vba-interpreter/guide/security))              |
| Let macros read and write files              | `nodePlatform` (one confined folder) or `browserPlatform` (memory or OPFS) ([guide](https://christophervr.github.io/vba-interpreter/guide/platforms))             |

There is no `eval` or `new Function` anywhere: source is parsed and interpreted. Sizes are capped
per value (one string, one array), not in total, so run untrusted macros in a Worker you can
terminate. Calls that would leave the sandbox (`Shell`, `Declare`, `CreateObject` of a class
nobody registered, file I/O) raise the error a VBA user would recognise unless the host grants
them.

## Platforms

A program has no files, environment variables or COM classes unless its host grants them, per
run, through a platform:

```ts
import { createInterpreter } from 'vba-interpreter';
import { MemoryFileSystem, browserPlatform } from 'vba-interpreter/browser';

// The macro's files: an in-memory folder it sees as C:\ (use nodePlatform({ root }) in Node).
const files = new MemoryFileSystem({ files: { 'in.txt': 'hello\r\n' } });
const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Main()',
				'    Dim s As String',
				'    Open "in.txt" For Input As #1: Line Input #1, s: Close #1',
				'    Open "out.txt" For Output As #1: Print #1, UCase(s): Close #1',
				'End Sub',
			].join('\r\n'),
		},
	],
	session: { platform: browserPlatform({ files }) },
});

console.log((await program.run('Main')).status, JSON.stringify(files.readText('out.txt')));
```

`vba-interpreter/node` confines the program to one folder (no `..`, devices, streams or links
out of it, read-only unless `write: true`); `vba-interpreter/browser` gives it an in-memory or
OPFS folder. `Open`, `Print #`, `Input #`, `Get`, `Put`, `Dir`, `Kill` and the rest then behave
as in Excel, and `CreateObject` makes `Scripting.Dictionary`, `VBScript.RegExp` and
`Scripting.FileSystemObject` on every platform. The network stays refused everywhere; `Shell`,
`Declare` and other COM classes are refused unless your host supplies them. See the
[platforms guide](https://christophervr.github.io/vba-interpreter/guide/platforms) and its [threat model](https://christophervr.github.io/vba-interpreter/guide/security#platforms).

## Compatibility

The interpreter gives exactly the output Excel gave on **282 of 282** macros of its conformance corpus, captured
from real Excel through its documented COM automation. The [compatibility page](https://christophervr.github.io/vba-interpreter/guide/compatibility)
lists what is supported, the known gaps and what is refused.

## Contributing

Issues and pull requests are welcome; see the [contributing guide](https://christophervr.github.io/vba-interpreter/contributing). Every code
example on the documentation site is a tested file in `docs/examples`.

### Automated releases

A push to main releases only after the verification and documentation jobs pass. CI tags the exact
verified commit and queues the existing npm workflow on that tag. Versions are patch releases calculated
from the v0.2.2 anchor on main's first-parent history, so a skipped or failed commit can leave a version
gap. Rerunning CI for the same commit reuses its tag. CI sets package.json to the release version only
in the packaging checkout; main is not changed by publishing. A late older release uses the npm
backfill dist-tag rather than moving latest backward. Each GitHub release lists relevant commit subjects, keeps the generated notes, and includes
the published npm tarball.

## License

[Apache-2.0](LICENSE)
