' CInt, CLng, CByte and assignment to integer types round half to even; Int and Fix do not round.
Option Explicit

Sub Main()
    Out CInt(2.5), CInt(3.5), CInt(-2.5), CInt(-3.5), CInt(2.5000001), CInt(0.5), CInt(1.5)
    Out CLng(-2.5), CLng(-1.5), CLng(4.5), CByte(254.5), CByte(253.5)
    Dim i As Integer, l As Long
    i = 6.5: l = 7.5
    Out i, l
    i = "8.5"
    Out i
    Out Int(-2.5), Fix(-2.5), Int(2.7), Fix(2.7), Round(2.5), Round(3.5), Round(-2.5)
    Out Round(2.345, 2), Round(2.355, 2), Round(1.005, 2), Round(0.125, 2)
    Out Show(Round(2.5)), Show(Round(CCur(2.5))), Show(Round(CSng(2.5))), Show(CLng(2.5))
End Sub
