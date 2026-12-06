import { createInterpreter } from 'vba-interpreter';
import {
	EMPTY,
	noMember,
	toDbl,
	vDbl,
	vStr,
	type Value,
	type VbaObject,
} from 'vba-interpreter/runtime';

// The host object protocol by hand: five methods. Names arrive as written in the source, so
// compare them case-insensitively; "" is the default member.
let celsius = 20;
const thermometer: VbaObject = {
	typeName: () => 'Thermometer',
	get(name, args) {
		switch (name.toLowerCase()) {
			case '':
			case 'celsius':
				return vDbl(celsius);
			case 'fahrenheit':
				return vDbl((celsius * 9) / 5 + 32);
			case 'describe':
				return vStr(`${celsius} degrees${args.length > 0 ? ` (${args.length} args)` : ''}`);
			default:
				return noMember(name);
		}
	},
	let(name, _args, value) {
		if (name.toLowerCase() !== 'celsius' && name !== '') noMember(name);
		celsius = toDbl(value);
	},
	set: (name) => noMember(name),
	call(name, args): Value {
		if (name.toLowerCase() === 'reset') {
			celsius = 0;
			return EMPTY;
		}
		return this.get(name, args) as Value;
	},
};

const output: string[] = [];
const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Main()',
				'    Debug.Print Thermo.Fahrenheit, Thermo',
				'    Thermo.Celsius = 100',
				'    Debug.Print TypeName(Thermo); " "; thermo.FAHRENHEIT',
				'    Thermo.Reset',
				'    Debug.Print Thermo.Describe(1, 2)',
				'    Thermo.Humidity = 5',
				'End Sub',
			].join('\r\n'),
		},
	],
	globals: { Thermo: thermometer },
	session: { debug: { print: (line) => output.push(line) } },
});

const result = await program.run('Main');
console.log(output);
console.log(result.error);
