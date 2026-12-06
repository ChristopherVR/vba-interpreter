' Run-time error numbers and messages raised by ordinary operations.
Option Explicit

Private Type TPt
    X As Long
End Type

Function Code(ByVal which As Long) As String
    Dim a(2) As Long, o As Object, c As New Collection, v As Variant, l As Long, s As String
    On Error GoTo h
    Select Case which
        Case 5: s = Left("abc", -1)
        Case 6: l = 2147483647: l = l + 1
        Case 9: a(3) = 1
        Case 11: l = 1 \ 0
        Case 13: l = "abc"
        Case 91: s = o.Name
        Case 94: s = Null
        Case 424: v = 5: Set o = v
        Case 438: Set o = c: o.Nope
        Case 449: Set o = c: o.Add
        Case 450: Set o = c: o.Add 1, "k", 1, 2, 3
        Case 457: c.Add 1, "k": c.Add 2, "k"
        Case 17: l = Sqr(-1)
    End Select
    Code = "ok"
    Exit Function
h:
    Code = Err.Number & " " & Err.Description
End Function

Sub Main()
    Dim n As Variant
    For Each n In Array(5, 6, 9, 11, 13, 91, 94, 424, 438, 449, 450, 457, 17)
        Out n, "->", Code(n)
    Next
End Sub
