' DateSerial rolls over out-of-range months and days; Year, Month, Day and Weekday read the parts.
Option Explicit

Sub Main()
    Out DateSerial(2024, 1, 31), DateSerial(2024, 13, 1), DateSerial(2024, 0, 1), DateSerial(2024, 3, 0)
    Out DateSerial(2023, 2, 29), DateSerial(2024, 2, 29), DateSerial(2024, 1, 366), DateSerial(2024, -1, -1)
    Out DateSerial(24, 5, 6), DateSerial(99, 1, 1), DateSerial(30, 1, 1), DateSerial(29, 1, 1)
    Dim d As Date
    d = DateSerial(2024, 7, 4)
    Out Year(d), Month(d), Day(d), Weekday(d), Weekday(d, vbMonday), Weekday(d, vbSaturday)
    Out Show(Year(d)), Show(Weekday(d)), Show(DateSerial(2024, 1, 1))
    Out Year(0), Month(0), Day(0), Year(#12:00:00 PM#)
    Out Show(Year(Null))
End Sub
