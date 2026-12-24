' Elements of an array in a Variant given beside an object whose default member runs code.
Public V, G As C
Function Mk(n) As C
Set Mk = New C: Mk.N = n
End Function
Function Arr(n): Arr = Array(Mk(n)): End Function
Sub Show(a, b): Out a.N, b: End Sub
Sub ShowV(ByVal a, b): Out a.N, b: End Sub
Function Dr(): V = Empty: Out "dropped", Err.Number: Dr = 1: End Function
Sub S(p): V = Empty: Out 1: Set p = Mk("b"): Out 2: End Sub
Sub T(ByRef x As Long): x = x + 1: End Sub
Sub Main()
On Error Resume Next
Dim d As New DD
V = Arr("a"): Show V(0), d + 1: Out "/1", Err.Number: Err.Clear: V = 0
V = Arr("b"): Show V(0), -d: Out "/2", Err.Number: Err.Clear: V = 0
V = Arr("c"): Show V(0), CStr(d): Out "/3", Err.Number: Err.Clear: V = 0
V = Arr("d"): ShowV V(0), d + 1: Out "/4", Err.Number: Err.Clear: V = 0
V = Arr("e"): S V(0): Out "/5", Err.Number: Err.Clear: V = 0
Dim c
For c = e To "1": Out c: Next: Out "/6", Err.Number
End Sub
