' Decimal subtype through CDec: exact decimal arithmetic, 28 digits and result types.
Option Explicit

Sub Main()
    Dim x As Variant, i As Long
    x = CDec(0)
    For i = 1 To 10
        x = x + CDec("0.1")
    Next
    Out Show(x), x = 1
    Out Show(CDec(1) / 3)
    Out Show(CDec("12345678901234567890.123")), Show(CDec(2) ^ 2)
    Out Show(CDec(10) * 1.5), Show(CDec(7) \ 2), Show(CDec(7) Mod 3)
    Out VarType(CDec(1)), TypeName(CDec(1) + 1), TypeName(CDec(1) + CCur(1))
    Out Show(CDec(2.5) + CLng(1)), Show(CDec("1.10")), Show(Round(CDec("2.675"), 2))
End Sub
