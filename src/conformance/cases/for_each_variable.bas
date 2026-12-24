' What For Each leaves in its variable, and elements the variable cannot hold.
Public gk As K, gv
Function Mk(n) As K
Set Mk = New K: Mk.N = n
End Function

Sub Main()
On Error Resume Next
Dim o As Object, k1 As K, c As New Collection, i, nn As New K, a(1) As K
c.Add 5: c.Add Mk(1)
Set o = Mk(2): For Each o In c: Out "a", Err.Number, TypeName(o): Err.Clear
Next: Out "A", TypeName(o)
Set k1 = Mk(3): For Each k1 In c: Out "b", Err.Number, TypeName(k1): Err.Clear: Next: Out "B", TypeName(k1)
nn.N = 4: For Each nn In c: Out "c", Err.Number, nn.N: Err.Clear: Next: Out "C", nn.N
Set gk = Mk(8): For Each gk In c: Out "e", Err.Number: Err.Clear: Next: Out "E", TypeName(gk)
i = 3: v5 = 5: For Each i In v5: Out "f", i, Err.Number: Err.Clear: Next: Out "F", i, Err.Number: Err.Clear
Dim s(1) As String: s(0) = "x": For Each i In s: Out i: Next: Out TypeName(i)
End Sub
