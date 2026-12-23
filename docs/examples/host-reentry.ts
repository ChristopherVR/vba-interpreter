import { createInterpreter } from 'vba-interpreter';
import { hostClass, vStr } from 'vba-interpreter/runtime';

// Feed.Refresh loads something, then runs a macro of the program that is waiting for it. Taking
// `reentry()` before the first await tells the program that the later call belongs to that run.
const feed = hostClass<null>({
	name: 'Feed',
	members: {
		Refresh: {
			call: async () => {
				const reenter = program.reentry();
				const price = await new Promise<string>((resolve) => setTimeout(resolve, 1, '42'));
				const result = await reenter(() => program.run('OnPrice', [vStr(price)]));
				return vStr(result.status);
			},
		},
	},
})(null);

const output: string[] = [];
const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Main()',
				'    Debug.Print "refresh: " & Feed.Refresh()',
				'End Sub',
				'Sub OnPrice(price)',
				'    Debug.Print "price: " & price',
				'End Sub',
			].join('\r\n'),
		},
	],
	globals: { Feed: feed },
	session: { debug: { print: (line) => output.push(line) } },
});

const result = await program.run('Main');
console.log(result.ok, output);
