' The order in which the arguments of a call end when a later one fails.
Function Make(n) As K
Set Make = New K: Make.T = n
End Function
Function Bad(a, b)
Err.Raise 5
End Function
Sub Take(a, b, c)
Out "take"
End Sub
Sub TakeA(ByVal a, b, c)
Out "take"
End Sub
Sub Main()
On Error Resume Next
Take Make(1), Make(2), Bad(Make(3), Make(4))
Out "-"
TakeA Array(Make(1)), Make(2), Bad(Make(3), Make(4))
Out "-"
Take Make(1), Take2(Make(5), Bad(Make(3), Make(4))), Make(6)
End Sub
Function Take2(a, b)
End Function
