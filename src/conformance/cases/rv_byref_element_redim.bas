' Passing an array element ByRef locks the array while the callee runs.
Option Explicit
Dim a() As Long

Sub Grow(ByRef x As Long)
    On Error GoTo h
    ReDim Preserve a(10)
    x = 42
    Out " grew, ubound", UBound(a)
    Exit Sub
h:
    Out " redim failed", Err.Number, Err.Description
    x = 43
End Sub

Sub Main()
    ReDim a(3)
    Grow a(1)
    Out "a(1) =", a(1), "ubound", UBound(a)
End Sub
