# vba-interpreter

[![npm](https://img.shields.io/npm/v/vba-interpreter)](https://www.npmjs.com/package/vba-interpreter)
[![CI](https://github.com/ChristopherVR/vba-interpreter/actions/workflows/ci.yml/badge.svg)](https://github.com/ChristopherVR/vba-interpreter/actions/workflows/ci.yml)
[![Docs](https://github.com/ChristopherVR/vba-interpreter/actions/workflows/docs.yml/badge.svg)](https://christophervr.github.io/vba-interpreter/)

Read, check and run VBA macros in JavaScript, without Office and without giving them access to
the machine.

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

There is no `eval` or `new Function` anywhere: source is parsed and interpreted. Sizes are capped
per value (one string, one array), not in total, so run untrusted macros in a Worker you can
terminate. Calls that would
leave the sandbox (`Shell`, `CreateObject` of anything but `Scripting.Dictionary` and
`VBScript.RegExp`, `Declare`, file I/O) raise the error a VBA user
would recognise.

## Compatibility

The interpreter gives exactly the output Excel gave on **240 of 240** macros of its conformance corpus, captured
from real Excel through its documented COM automation. The [compatibility page](https://christophervr.github.io/vba-interpreter/guide/compatibility)
lists what is supported, the known gaps and what is refused.

## Contributing

Issues and pull requests are welcome; see the [contributing guide](https://christophervr.github.io/vba-interpreter/contributing). Every code
example on the documentation site is a tested file in `docs/examples`.

## License

[Apache-2.0](LICENSE)
