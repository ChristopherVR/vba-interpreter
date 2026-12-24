' The variable of a For Each after the loop has gone through every element.
Function Mk(n) As K
Set Mk = New K: Mk.N = n
End Function

Sub Main()
On Error Resume Next
Dim v, o As Object, k1 As K, c As New Collection, a(1) As Long, d, e As New Collection
a(0) = 3: a(1) = 4
For Each v In a: Next: Out TypeName(v)
v = 5: For Each v In e: Next: Out TypeName(v)
For Each v In a: Exit For: Next: Out TypeName(v), v
c.Add Mk(1): c.Add Mk(2)
For Each v In c: Next: Out TypeName(v)
For Each o In c: Next: Out TypeName(o)
For Each k1 In c: Next: Out TypeName(k1)
For Each k1 In c: Exit For: Next: Out TypeName(k1), k1.N
Set k1 = Mk(9): For Each k1 In e: Next: Out TypeName(k1)
Set d = CreateObject("Scripting.Dictionary"): d.Add "x", 1
For Each v In d: Next: Out TypeName(v)
For Each v In Array(Mk(3), Mk(4)): Out "in", v.N: Next
Out "after"
v = 7: For Each v In Array(): Next: Out TypeName(v)
End Sub
