' CallByName hands over variables by reference, as a late-bound call does.
Sub Main()
Dim o As Object, v, i As Integer, l As Long, s As String, a(1) As Integer, d As Double
Set o = New K: v = 3: i = 3: l = 3: s = "3": d = 2.5
On Error Resume Next
CallByName o, "L", VbMethod, v: Out "a", Err.Number, v: Err.Clear
CallByName o, "L", VbMethod, i: Out "b", Err.Number, i: Err.Clear
CallByName o, "L", VbMethod, l: Out "c", Err.Number, l: Err.Clear
CallByName o, "L", VbMethod, s: Out "d", Err.Number, s: Err.Clear
CallByName o, "L", VbMethod, (v): Out "e", Err.Number: Err.Clear
CallByName o, "L", VbMethod, "4": Out "f", Err.Number: Err.Clear
CallByName o, "P", VbMethod: Out "g", Err.Number: Err.Clear
CallByName o, "N", VbMethod: Out "h", Err.Number: Err.Clear
Out CallByName(o, "P", VbMethod), Err.Number: Err.Clear
Out CallByName(o, "F", VbGet), Err.Number: Err.Clear
Out CallByName(o, "N", VbGet, 1), Err.Number: Err.Clear
CallByName o, "S", VbGet: Out "k", Err.Number: Err.Clear
CallByName o, "S", VbMethod, 1: Out "l", Err.Number: Err.Clear
CallByName o, "L", VbMethod: Out "m", Err.Number: Err.Clear
End Sub
