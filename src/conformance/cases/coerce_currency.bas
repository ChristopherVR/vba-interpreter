' Currency keeps four decimal places exactly and rounds half to even at the fifth.
Option Explicit

Sub Main()
    Dim c As Currency, d As Double, i As Long
    For i = 1 To 10
        c = c + 0.1
        d = d + 0.1
    Next
    Out c, c = 1, d = 1
    Out Show(CCur(1.23456)), Show(CCur(1.23455)), Show(CCur(1.23465)), Show(CCur(-0.00005))
    Out Show(CCur(1) / 3), Show(CCur(10) * 3), Show(CCur(2) + 1), Show(CCur(2) + 1.5)
    Out Show(CCur("12.345678")), Show(CCur(922337203685477#))
    c = 1234567.891
    Out c, c * 1000, Show(c * 1000)
    On Error Resume Next
    c = 1E+16
    Out "too big", Err.Number
End Sub
