' The order in which the temporary objects of a statement end.
Function Make(n) As K
Set Make = New K: Make.T = n
End Function
Sub Take(a, b, c)
Out "take"
End Sub
Sub TakeV(ByVal a, ByVal b, ByVal c)
Out "takev"
End Sub
Function Pass(a) As Long
Out "pass"
End Function
Sub Main()
On Error Resume Next
Take Make(1), Make(2), Make(3)
Out "-"
TakeV Make(1), Make(2), Make(3)
Out "-"
Make(1).Fail Make(2), Make(3)
Out "-"
Out Make(1).T, Make(2).T
Out "-"
Dim x: x = Make(1).T + Make(2).T
Out "-"
x = Pass(Make(1)) + Pass(Make(2))
Out "-"
Dim o As Object: Set o = Make(9)
o.Fail Make(2), Make(3)
Out "-"
o.FailV Make(2), Make(3)
Out "-"
Take Pass(Make(1)), Make(2).T, Make(3)
End Sub
