' Integer division and Mod with negatives and doubles: operands are rounded to integers first.
Option Explicit

Sub Main()
    Out 7 \ 2, -7 \ 2, 7 \ -2, -7 \ -2
    Out 7 Mod 3, -7 Mod 3, 7 Mod -3, -7 Mod -3
    Out 7.5 \ 2, 8.5 \ 2, 6.5 Mod 4, 7.5 Mod 4, 5 Mod 2.5
    Out Show(10 \ 3), Show(CLng(10) \ 3), Show(10.6 \ 3), Show(10 Mod 3.4)
    Out Show(CByte(9) \ CByte(2)), Show(CByte(9) Mod CByte(2))
    Out Show("17" \ "5"), Show("17" Mod 5)
    On Error Resume Next
    Dim r As Variant
    r = 5 \ 0
    Out "int div by zero", Err.Number
    Err.Clear
    r = 5 Mod 0
    Out "mod by zero", Err.Number
    Err.Clear
    r = 5 \ 0.4
    Out "divisor rounds to zero", Err.Number
End Sub
