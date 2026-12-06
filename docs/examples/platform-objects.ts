import { createInterpreter } from 'vba-interpreter';
import { browserPlatform } from 'vba-interpreter/browser';
import { hostClass, toStr, vStr } from 'vba-interpreter/runtime';

// A class of your own for CreateObject. It is your code, running with your privileges: it only
// records what the macro asked for; the host decides later whether to send anything.
const outbox: string[] = [];
const makeMailer = hostClass<null>({
	name: 'Mailer',
	members: {
		Send: {
			params: ['To', 'Subject'],
			required: 2,
			get: (_self, [to, subject]) => {
				outbox.push(`${toStr(to!)}: ${toStr(subject!)}`);
				return vStr('queued');
			},
		},
	},
});

const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Main()',
				'    Dim seen As Object, re As Object, m As Object, mailer As Object',
				'    Set seen = CreateObject("Scripting.Dictionary")',
				'    Set re = CreateObject("VBScript.RegExp")',
				'    re.Pattern = "[\\w.]+@[\\w.]+"',
				'    re.Global = True',
				'    Set mailer = CreateObject("Acme.Mailer")',
				'    For Each m In re.Execute("ann@x.org, bob@y.org, ann@x.org")',
				'        If Not seen.Exists(m.Value) Then',
				'            seen.Add m.Value, True',
				'            Debug.Print mailer.Send(m.Value, "Report")',
				'        End If',
				'    Next',
				'    On Error Resume Next',
				'    Set mailer = CreateObject("Outlook.Application")',
				'    Debug.Print Err.Number; Err.Description',
				'End Sub',
			].join('\r\n'),
		},
	],
	session: {
		platform: browserPlatform({ objects: { 'Acme.Mailer': () => makeMailer(null) } }),
		debug: { print: (line) => console.log(line) },
	},
});

await program.run('Main');
console.log(outbox);
