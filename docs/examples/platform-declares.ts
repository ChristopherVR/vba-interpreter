import { createInterpreter } from 'vba-interpreter';
import { browserPlatform } from 'vba-interpreter/browser';
import { vLng, vStr } from 'vba-interpreter/runtime';

const platform = browserPlatform({
	declares: {
		// Keyed by library and entry point; an Alias is the entry point.
		'advapi32!GetUserNameA': ([buffer, size]) => {
			buffer?.set(vStr('ann\0'.padEnd(20)));
			size?.set(vLng(4));
			return vLng(1);
		},
	},
});

const source = `
Private Declare PtrSafe Function GetUserName Lib "advapi32.dll" Alias "GetUserNameA" _
    (ByVal lpBuffer As String, nSize As Long) As Long
Private Declare PtrSafe Sub Sleep Lib "kernel32" (ByVal ms As Long)

Sub Main()
    Dim buffer As String, size As Long
    buffer = Space$(20): size = 20
    If GetUserName(buffer, size) Then Debug.Print Left$(buffer, size - 1)
    On Error Resume Next
    Sleep 10
    Debug.Print Err.Number; Err.Description
End Sub`;

const program = createInterpreter({
	modules: [{ name: 'Module1', kind: 'standard', source }],
	session: { platform, debug: { print: (line) => console.log(line) } },
});
await program.run('Main');
