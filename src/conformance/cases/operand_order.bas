' Nothing and objects without a default member as operands: error 13 or 91.
Function F() As Long
Out "F": F = 1
End Function
Sub Main()
Dim v, x, o As Object, k1 As K
On Error Resume Next
Set v = Nothing
x = v + F(): Out Err.Number: Err.Clear
x = o + F(): Out Err.Number: Err.Clear
x = F() + o: Out Err.Number: Err.Clear
x = F() + v: Out Err.Number: Err.Clear
x = v & "a": Out Err.Number: Err.Clear
x = o & "a": Out Err.Number: Err.Clear
x = (v = 1): Out Err.Number: Err.Clear
x = (o = 1): Out Err.Number: Err.Clear
x = -v: Out Err.Number: Err.Clear
x = -o: Out Err.Number: Err.Clear
x = Not v: Out Err.Number: Err.Clear
x = CLng(v): Out Err.Number: Err.Clear
x = CLng(o): Out Err.Number: Err.Clear
Set o = New K: x = o + F(): Out Err.Number: Err.Clear
x = F() + o: Out Err.Number: Err.Clear
If v Then Out "t"
Out Err.Number: Err.Clear
x = v: Out Err.Number: Err.Clear
Dim n As Long: n = v: Out Err.Number: Err.Clear
n = o: Out Err.Number: Err.Clear
End Sub
