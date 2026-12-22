import { createInterpreter } from 'vba-interpreter';
import { EMPTY, EventHub, hostClass, toStr, vStr, type VbaObject } from 'vba-interpreter/runtime';

/** What the page keeps for one form: its caption, its events and how to end a modal Show. */
interface FormWindow {
	caption: string;
	readonly events: EventHub;
	self?: VbaObject;
	close?: () => void;
}

const windows = new WeakMap<VbaObject, FormWindow>();
const makeForm = hostClass<FormWindow>({
	name: 'UserForm',
	members: {
		Caption: {
			get: (w) => vStr(w.caption),
			let: (w, _args, value) => void (w.caption = toStr(value)),
		},
		Show: {
			call: async (w) => {
				console.log(`[shown: ${w.caption}]`);
				await new Promise<void>((resolve) => {
					w.close = resolve;
					// A page raises this when the user clicks the button.
					setTimeout(() => void w.events.raise(w.self!, 'OK_Click', []), 0);
				});
				console.log('[closed]');
				return EMPTY;
			},
		},
	},
	connect: (w, sink) => w.events.connect(sink),
});

const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: `
Sub Main()
    AskForm.Show
    Debug.Print "back in Main"
End Sub`,
		},
		{
			name: 'AskForm',
			kind: 'form',
			source: `
Private Sub UserForm_Initialize()
    Me.Caption = "Sure?"
End Sub
Private Sub OK_Click()
    Debug.Print "clicked"
    Unload Me
End Sub
Private Sub UserForm_QueryClose(Cancel As Integer, CloseMode As Integer)
    Debug.Print "closing", CloseMode = vbFormCode
End Sub`,
		},
	],
	session: { debug: { print: (line) => console.log(line) } },
	createUserForm: () => {
		const w: FormWindow = { caption: '', events: new EventHub() };
		w.self = makeForm(w);
		windows.set(w.self, w);
		return w.self;
	},
	unloadUserForm: (_module, form) => {
		// Ends the modal Show, and says whether the form was visible.
		const w = windows.get(form);
		w?.close?.();
		return w?.close !== undefined;
	},
});
await program.run('Main');
