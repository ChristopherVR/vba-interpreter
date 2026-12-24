' The same on the right of a late-bound and an early-bound Property Let.
Function Id(x): Out "id", x: Id = x: End Function
Function M2(x, y): Out "M2": M2 = x + y: End Function
Function Mk() As K: Out "mk": Set Mk = New K: End Function
Sub Main()
Dim o As Object, c As New K, x, kk: kk = 1: Set o = New K
On Error Resume Next
o.P(Id(1)) = c.F2V(Id(2), 2): Out "/2", Err.Number: Err.Clear
o.P(Id(1)) = c.F2(2, Id(2)): Out "/5", Err.Number: Err.Clear
o.P(Id(1)) = M2(Id(2), Id(3)) + 1: Out "/8", Err.Number: Err.Clear
o.P(Id(1)) = c.F2T(Id(2), 2): Out "/11", Err.Number: Err.Clear
o.P(Id(1)) = Mk().F2(Id(2), 2): Out "/14", Err.Number: Err.Clear
c.P(Id(1)) = o.F2(Id(2), 2) + Id(3): Out "/17", Err.Number: Err.Clear
Mk().P(Id(1)) = c.F2(Id(2), 2) + Id(3): Out "/20", Err.Number: Err.Clear
x = M2(Id(1), 2) + c.F2(Id(2), 2): Out "/23", Err.Number: Err.Clear
x = Id(1) + c.F2(c.F2(Id(2), 2), Id(3)): Out "/26", Err.Number: Err.Clear
x = Id(1) + c.F2(Id(2) + 1, 2): Out "/29", Err.Number: Err.Clear
c.T2 Id(1), c.F2(Id(2), 2): Out "/32", Err.Number: Err.Clear
x = Id(1) + c.F2L(Id(2) + 1, 2): Out "/35", Err.Number: Err.Clear
End Sub
