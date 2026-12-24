' The same in conditions, bounds and stores.
Function Id(x): Out "id", x: Id = x: End Function
Function M2(x, y): Out "M2": M2 = x + y: End Function
Function M3(x, y, z): Out "M3": M3 = x + y: End Function
Function M4(x, Optional y): Out "M4": M4 = x: End Function
Function MP(ParamArray y()): Out "MP": MP = 1: End Function
Sub Main()
Dim o As Object, c As New K, x, i, z(5), w: Set o = New K: w = Array(1, 2, 3)
On Error Resume Next
Do While Id(1) + c.F2(Id(2), 2) = 99: Loop: Out "/1", Err.Number: Err.Clear
For i = Id(1) To c.F2(Id(2), 2): Exit For: Next: Out "/4", Err.Number: Err.Clear
x = Id(3) + c.F2(w(Id(1)), Id(2)): Out "/7", Err.Number: Err.Clear
o.P(M2(Id(1), 2)) = M2(Id(2), 2): Out "/10", Err.Number: Err.Clear
x = Id(1) + M2(2, Id(2)): Out "/13", Err.Number: Err.Clear
While Id(1) + c.F2(Id(2), 2) = 99: Wend: Out "/16", Err.Number: Err.Clear
ReDim q(Id(1) + c.F2(Id(2), 2)): Out "/19", Err.Number: Err.Clear
x = Not c.F2(Id(1), 1) Or Id(2): Out "/22", Err.Number: Err.Clear
End Sub
