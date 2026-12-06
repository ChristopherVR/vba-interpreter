' Booleans in arithmetic are -1 and 0; numbers in boolean context; result types of mixed operations.
Option Explicit

Sub Main()
    Out True + True, True * 5, False - 1, -True, True / 2
    Out Show(True + True), Show(True + 1), Show(True + 1.5), Show(True & "")
    Dim b As Boolean
    b = 5
    Out b, CInt(b)
    b = 0.0001
    Out b
    b = "true"
    Out b
    b = "0"
    Out b
    Dim i As Integer
    i = True
    Out i
    Out CBool(-0), CBool(0.4), CBool("-1"), CStr(True), CStr(False)
    On Error Resume Next
    b = "yes"
    Out "string yes to Boolean", Err.Number
    Err.Clear
    Out Show(True = -1), Show(True And 3), Show(False Or 6)
End Sub
