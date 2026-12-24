' Let and Set of the items of a Collection reached through Object and a Variant.
Sub Main()
Dim c As New Collection, o As Object, v, k As New K
On Error Resume Next
c.Add 1: c.Add New K: c.Add Nothing
Set o = c: Set v = c: Set k.C = c
o(9) = 1: Out Err.Number: Err.Clear
o(1) = 1: Out Err.Number: Err.Clear
o(2) = 1: Out Err.Number: Err.Clear
v(9) = 1: Out Err.Number: Err.Clear
v(1) = 1: Out Err.Number: Err.Clear
v("a") = 1: Out Err.Number: Err.Clear
o.Item(9) = 1: Out Err.Number: Err.Clear
o.Item(1) = 1: Out Err.Number: Err.Clear
Set v(1) = k: Out Err.Number: Err.Clear
Set v(1) = 5: Out Err.Number: Err.Clear
End Sub
