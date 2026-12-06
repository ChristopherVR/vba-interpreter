' The / operator returns a Double (Single for Single operands) even for exact integer quotients.
Option Explicit

Sub Main()
    Out Show(6 / 3), Show(7 / 2), Show(CInt(1) / CInt(3))
    Out Show(CSng(1) / CSng(4)), Show(CSng(1) / 3)
    Out Show(CCur(10) / 4), Show(CDec(1) / 3)
    Out Show(1 / 3 * 3), Show(2 / 3)
    Dim l As Long
    l = 7 / 2
    Out "Long from 3.5", l
    l = 5 / 2
    Out "Long from 2.5", l
    On Error Resume Next
    Dim d As Double
    d = 1 / 0
    Out "1/0", Err.Number
    Err.Clear
    d = 0 / 0
    Out "0/0", Err.Number
End Sub
