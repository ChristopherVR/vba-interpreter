' TimeSerial with overflowing parts, Hour/Minute/Second, TimeValue and the time part of dates.
Option Explicit

Sub Main()
    Out TimeSerial(14, 30, 0), TimeSerial(0, 90, 0), TimeSerial(0, 0, 3661), TimeSerial(25, 0, 0), TimeSerial(0, -1, 0)
    Out CDbl(TimeSerial(12, 0, 0)), CDbl(TimeSerial(6, 0, 0)), CDbl(TimeSerial(25, 0, 0))
    Dim t As Date
    t = TimeSerial(23, 59, 59)
    Out Hour(t), Minute(t), Second(t)
    t = #3/1/2024 7:08:09 AM#
    Out Hour(t), Minute(t), Second(t), TimeValue("13:05"), TimeValue("1:05 pm"), TimeValue("2024-03-01 18:00")
    Out Hour(0.75), Minute(0.5 + 1 / 1440), Second(1 / 86400 * 59.6)
    Out t - Int(t) = TimeSerial(7, 8, 9), Show(TimeSerial(1, 2, 3))
End Sub
