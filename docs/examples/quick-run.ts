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
