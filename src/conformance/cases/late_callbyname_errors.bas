' An error raised in what CallByName calls keeps its number at most: not its text or its source.
Sub Show(ByVal what As String)
Out what, Err.Number, Err.Source, Err.Description, Err.HelpContext: Err.Clear
End Sub
Sub Main()
Dim o As Object, k As New K, v, x
Set o = k
On Error Resume Next
For Each v In Array(5, 13, 1004, 440, 746, 40000, 65535, 70000)
CallByName o, "Boom", VbMethod, v: Show "n"
Next
For Each v In Array(-1, vbObjectError, vbObjectError + 513, &H800A000B, &H80020005)
CallByName o, "Boom", VbMethod, v: Show "h"
Next
CallByName o, "Conv", VbMethod: Show "conv"
x = 7: x = CallByName(o, "G", VbGet): Out x: Show "get"
CallByName o, "G", VbLet, 1: Show "let"
CallByName o, "None", VbMethod: Show "none"
o.Boom vbObjectError + 513: Show "late"
k.Boom 1004: Show "early"
End Sub
