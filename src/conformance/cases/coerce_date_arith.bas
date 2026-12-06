' Dates are Doubles underneath: adding numbers, subtracting dates and comparing them.
Option Explicit

Sub Main()
    Dim d As Date, e As Date
    d = #3/15/2024#
    e = #3/20/2024 6:00:00 PM#
    Out Show(d + 1), Show(e - d), Show(d - 1.5), Show(CDbl(d))
    Out Show(d + "1"), Show(1 + d), Show(d * 1)
    Out e > d, Int(e) = DateSerial(2024, 3, 20), CDbl(e) - Int(CDbl(e))
    Out Show(CDate(0)), Show(CDate(1)), Show(CDate(-1)), Show(CDate(0.5)), Show(CDate(2.25))
    Out Show(#12/31/1899#), Show(#1/1/100#), Show(#12/31/9999#)
    Out Show(#2:30:00 PM#), Show(#14:30#), CDbl(#6:00:00 AM#)
    Out Show(DateSerial(2024, 2, 29) + 365)
    On Error Resume Next
    d = DateSerial(9999, 12, 31)
    d = d + 1
    Out "past year 9999", Err.Number
End Sub
