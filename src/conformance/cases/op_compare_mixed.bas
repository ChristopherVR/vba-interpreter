' Comparisons between Variants holding strings and numbers, and between typed variables.
Option Explicit

Sub Main()
    Dim a As Variant, b As Variant
    a = "10": b = 9
    Out a > b, a = "10", b < "9a"
    a = "10": b = "9"
    Out a > b
    a = 10: b = 9
    Out a > b
    Dim s As String, n As Long
    s = "10": n = 9
    Out s > n, n < s, s = 10
    a = "abc": b = 5
    Out a > b
    a = Empty
    Out a = 0, a = "", a < 1, IsEmpty(a)
    Out 1 = 1#, 0.1 + 0.2 = 0.3, CSng(0.1) = 0.1, CDbl(CSng(0.5)) = 0.5
    Out True = -1, True = 1, False = 0, "True" = True
    On Error Resume Next
    Dim t As Boolean
    t = (s = "x10")
    Out t
    Dim r As Variant
    r = ("abc" > n)
    Out "typed string vs typed number non-numeric", Err.Number
End Sub
