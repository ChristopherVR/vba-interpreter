' Public variables of a class given indexes, through the class and through Object.
Function F() As Long
Out "F": F = 1
End Function
Sub Main()
Dim k As New K, o As Object, d As Object, c As New Collection
Set d = CreateObject("Scripting.Dictionary")
Set o = k
On Error Resume Next
Set k.Arr = d
k.Arr("a") = 1: Out Err.Number, d.Count: Err.Clear
o.Arr("b") = 1: Out Err.Number, d.Count: Err.Clear
Set k.Arr("c") = c: Out Err.Number, d.Count: Err.Clear
Set o.Arr("d") = c: Out Err.Number, d.Count: Err.Clear
k.Arr = Array(1, 2)
Set k.Arr(1) = c: Out Err.Number: Err.Clear
Set o.Arr(1) = c: Out Err.Number: Err.Clear
k.Arr(F()) = F(): Out Err.Number: Err.Clear
o.Arr(F()) = F(): Out Err.Number: Err.Clear
k.Arr(9) = 1: Out Err.Number: Err.Clear
k.Arr = 5
k.Arr(1) = 1: Out Err.Number: Err.Clear
o.Arr(1) = 1: Out Err.Number: Err.Clear
k.G(1) = 5: Out Err.Number: Err.Clear
o.G(1) = 5: Out Err.Number: Err.Clear
k.GO("x") = 5: Out Err.Number: Err.Clear
o.GO("x") = 5: Out Err.Number: Err.Clear
Set k.Ob = d
k.Ob("z") = 5: Out Err.Number, d.Count: Err.Clear
o.Ob("y") = 5: Out Err.Number, d.Count: Err.Clear
k.L = 5
o.L(1) = 5: Out Err.Number: Err.Clear
With k
.Arr = Array(1, 2)
.Arr(1) = 9: Out Err.Number: Err.Clear
Out .Arr(1)
End With
CallByName k, "Arr", vbLet, 1, 5: Out Err.Number: Err.Clear
k.Self
End Sub
