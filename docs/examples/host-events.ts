import { createInterpreter } from 'vba-interpreter';
import {
	EventHub,
	hostClass,
	tempRef,
	toStr,
	vBool,
	vStr,
	type VbaObject,
} from 'vba-interpreter/runtime';

// An event source: the object's `connect` subscribes a sink, and the host raises events through
// an `EventHub`. A `WithEvents` variable connects when an object is stored in it.
interface ButtonState {
	readonly caption: string;
	readonly events: EventHub;
	self?: VbaObject;
}
const makeButton = hostClass<ButtonState>({
	name: 'Button',
	members: { Caption: { get: (s) => vStr(s.caption) } },
	connect: (s, sink) => s.events.connect(sink),
});
const state: ButtonState = { caption: 'Save', events: new EventHub() };
const button = makeButton(state);

const output: string[] = [];
const program = createInterpreter({
	modules: [
		{
			name: 'Handlers',
			kind: 'class',
			source: [
				'Private WithEvents btn As Button',
				'Public Sub Attach(ByVal b As Object)',
				'    Set btn = b',
				'End Sub',
				'Private Sub btn_Click(ByVal clicks As Long, Cancel As Boolean)',
				'    Debug.Print btn.Caption & " clicked " & clicks & " time(s)"',
				'    Cancel = clicks > 1',
				'End Sub',
			].join('\r\n'),
		},
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Private keep As Handlers',
				'Sub Setup()',
				'    Set keep = New Handlers',
				'    keep.Attach TheButton',
				'End Sub',
			].join('\r\n'),
		},
	],
	globals: { TheButton: button },
	session: { debug: { print: (line) => output.push(line) } },
});

await program.run('Setup');
console.log('connected sinks:', state.events.size);

// The host raises the event; ByRef arguments come back through the references.
for (const clicks of [1, 2]) {
	const cancel = tempRef(vBool(false));
	await state.events.raise(button, 'Click', [tempRef(vStr(String(clicks))), cancel]);
	console.log(output.at(-1), '| cancel =', toStr(cancel.get()));
}
program.dispose();
