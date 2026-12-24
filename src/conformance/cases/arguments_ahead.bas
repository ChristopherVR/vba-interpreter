' Calls among the arguments of an early-bound call run before the rest of the statement.
Function Id(x): Out "id", x: Id = x: End Function
Function M2(x, y): Out "M2": M2 = x + y: End Function
Function M3(x, y, z): Out "M3": M3 = x + y: End Function
Function M4(x, Optional y): Out "M4": M4 = x: End Function
Function MP(ParamArray y()): Out "MP": MP = 1: End Function
Sub Main()
Dim o As Object, c As New K, x, i, z(5), w: Set o = New K: w = Array(1, 2, 3)
On Error Resume Next
Out Id(1) + c.F2(Id(2), 2): Out "/0", Err.Number: Err.Clear
For i = Id(1) + c.F2(Id(2), 2) To 1: Next: Out "/3", Err.Number: Err.Clear
x = c.F2(z(Id(1)), Id(2)) + Id(3): Out "/6", Err.Number: Err.Clear
c.P(M2(Id(1), 2)) = Id(3): Out "/9", Err.Number: Err.Clear
x = Id(1) + M3(Id(2), Id(3), Id(4)): Out "/12", Err.Number: Err.Clear
Do: Loop Until Id(1) + c.F2(Id(2), 2) = 5: Out "/15", Err.Number: Err.Clear
x = Id(1) + M2(Id(2), y:=2): Out "/18", Err.Number: Err.Clear
x = Id(1) + MP(Id(2), Id(3)): Out "/21", Err.Number: Err.Clear
End Sub
