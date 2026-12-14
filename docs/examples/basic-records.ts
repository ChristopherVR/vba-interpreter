import { createInterpreter } from 'vba-interpreter';
import { hostClass, toStr, vStr } from 'vba-interpreter/runtime';

const label = hostClass<{ text: string }>({
	name: 'Label',
	members: {
		Text: {
			get: (record) => vStr(record.text),
			let: (record, _args, value) => {
				record.text = toStr(value);
			},
		},
	},
});

const program = createInterpreter({
	dataStructs: { 'Report.Label': () => label({ text: '' }) },
	maxDataStructs: 8,
	modules: [
		{
			name: 'Demo',
			kind: 'standard',
			basic: true,
			source: `Option Compatible
Function Heading() As String
    Dim labels(1) As Report.Label
    labels(0).Text = "Region"
    labels(1).Text = "Total"
    Heading = labels(0).Text & " / " & labels(1).Text
End Function`,
		},
	],
});

const result = await program.run('Demo.Heading');
if (result.ok && result.value) console.log(toStr(result.value));
program.dispose();
