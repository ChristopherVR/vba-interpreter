' DatePart, WeekdayName and MonthName, with first-day-of-week and abbreviation options.
Option Explicit

Sub Main()
    Dim d As Date
    d = #8/15/2024 2:45:30 PM#
    Out DatePart("yyyy", d), DatePart("q", d), DatePart("m", d), DatePart("y", d), DatePart("d", d)
    Out DatePart("w", d), DatePart("ww", d), DatePart("h", d), DatePart("n", d), DatePart("s", d)
    Out DatePart("w", d, vbMonday), DatePart("ww", #1/1/2024#), DatePart("ww", #12/31/2024#)
    Out DatePart("ww", #12/31/2024#, vbMonday, vbFirstFourDays), DatePart("ww", #1/1/2021#, vbMonday, vbFirstFourDays)
    Out WeekdayName(1), WeekdayName(7, True), WeekdayName(1, False, vbMonday), WeekdayName(Weekday(d))
    Out MonthName(1), MonthName(12, True), MonthName(Month(d))
    On Error Resume Next
    Out MonthName(13)
    Out "MonthName 13", Err.Number
End Sub
