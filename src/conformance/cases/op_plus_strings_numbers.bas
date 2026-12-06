' The + operator adds numbers, concatenates two strings and converts a numeric string next to a number.
Option Explicit

Sub Main()
    Dim a As Variant, b As Variant
    a = "1": b = "2"
    Out Show(a + b), Show(a & b)
    a = "1": b = 2
    Out Show(a + b), Show(a & b)
    Dim s As String, n As Long
    s = "10": n = 5
    Out Show(s + n), Show(n + s), Show(s & n)
    Out Show("3" + 4.5), Show(1 + "2.5")
    Out Show("a" + "b"), Show(1 & 2), Show(1.5 & "")
    On Error Resume Next
    Dim r As Variant
    r = "abc" + 1
    Out "non-numeric string plus number", Err.Number
    Err.Clear
    Out Show(True + "1"), Show(Empty + "x"), Show(Null + "x")
End Sub
