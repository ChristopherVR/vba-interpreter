' A payment schedule: add business days skipping weekends and listed holidays, month-end rules with DateAdd.
Option Explicit

Private holidays As Collection

Private Function IsHoliday(ByVal d As Date) As Boolean
    Dim h As Variant
    For Each h In holidays
        If h = d Then IsHoliday = True: Exit Function
    Next
End Function

Private Function IsBusinessDay(ByVal d As Date) As Boolean
    Dim wd As Long
    wd = Weekday(d, vbMonday)
    IsBusinessDay = (wd <= 5) And Not IsHoliday(d)
End Function

Function AddBusinessDays(ByVal d As Date, ByVal n As Long) As Date
    Dim stepDir As Long
    stepDir = IIf(n >= 0, 1, -1)
    Do While n <> 0
        d = d + stepDir
        If IsBusinessDay(d) Then n = n - stepDir
    Loop
    AddBusinessDays = d
End Function

Function NextBusinessDay(ByVal d As Date) As Date
    Do While Not IsBusinessDay(d)
        d = d + 1
    Loop
    NextBusinessDay = d
End Function

Function BusinessDaysBetween(ByVal a As Date, ByVal b As Date) As Long
    Dim d As Date
    For d = a + 1 To b
        If IsBusinessDay(d) Then BusinessDaysBetween = BusinessDaysBetween + 1
    Next
End Function

Sub Main()
    Set holidays = New Collection
    holidays.Add #1/1/2024#
    holidays.Add #5/27/2024#
    holidays.Add #7/4/2024#
    holidays.Add #12/25/2024#
    Out Format(AddBusinessDays(#7/1/2024#, 5), "ddd yyyy-mm-dd"), Format(AddBusinessDays(#12/20/2024#, 3), "ddd yyyy-mm-dd")
    Out Format(AddBusinessDays(#1/2/2024#, -1), "ddd yyyy-mm-dd"), BusinessDaysBetween(#1/1/2024#, #1/31/2024#)
    Dim start As Date, i As Long, due As Date
    start = #1/31/2024#
    For i = 0 To 11
        due = DateAdd("m", i, start)
        Out Format(due, "yyyy-mm-dd"), "->", Format(NextBusinessDay(due), "ddd yyyy-mm-dd"), WeekdayName(Weekday(due), True)
    Next
End Sub
