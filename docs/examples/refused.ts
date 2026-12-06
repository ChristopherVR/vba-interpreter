import { createInterpreter } from 'vba-interpreter';

// Nothing here reaches the operating system. What a macro would use to leave the sandbox
// fails with the error a VBA user would recognise, and the message names what was refused.
const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Private Declare PtrSafe Function GetTickCount Lib "kernel32" () As Long',
				'Function Try(ByVal what As String) As String',
				'    On Error GoTo Failed',
				'    Select Case what',
				'        Case "Declare": Try = GetTickCount()',
				'        Case "CreateObject": Try = TypeName(CreateObject("WScript.Shell"))',
				'        Case "GetObject": Try = TypeName(GetObject(, "Excel.Application"))',
				'        Case "Shell": Try = Shell("calc.exe")',
				'        Case "SendKeys": SendKeys "{ENTER}"',
				'        Case "Open": Open "C:\\data.txt" For Input As #1',
				'        Case "Kill": Kill "C:\\data.txt"',
				'        Case "Dir": Try = Dir("C:\\*.*")',
				'        Case "SaveSetting": SaveSetting "App", "Section", "Key", "Value"',
				'    End Select',
				'    Exit Function',
				'Failed:',
				'    Try = Err.Number & ": " & Err.Description',
				'End Function',
			].join('\r\n'),
		},
	],
});

// A Declare statement is a warning when the project loads; calling it is a run-time error.
for (const d of program.diagnostics) console.log(d.severity, d.message);

const features = ['Declare', 'CreateObject', 'GetObject', 'Shell', 'SendKeys', 'Open', 'Kill'];
for (const what of [...features, 'Dir', 'SaveSetting']) {
	const r = await program.run('Try', [{ vt: 8, v: what }]);
	console.log(`${what}: ${r.value?.vt === 8 ? r.value.v : JSON.stringify(r)}`);
}
