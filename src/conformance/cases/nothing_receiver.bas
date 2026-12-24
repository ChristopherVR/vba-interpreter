' What a call or a store on Nothing still evaluates before error 91.
Function F() As Long
Out "F": F = 1
End Function
Sub Main()
Dim o As K, q As Object
On Error Resume Next
o.Prop = F(): Out Err.Number: Err.Clear
o.Fld = F(): Out Err.Number: Err.Clear
o.Sb F(): Out Err.Number: Err.Clear
Set o.Ob = New K: Out Err.Number: Err.Clear
o.Idx(F()) = F(): Out Err.Number: Err.Clear
q.Prop = F(): Out Err.Number: Err.Clear
q.Sb F(): Out Err.Number: Err.Clear
o.Fld = "x": Out Err.Number: Err.Clear
o.Prop = "x": Out Err.Number: Err.Clear
Dim x: x = o.Fn(F()): Out Err.Number: Err.Clear
End Sub
