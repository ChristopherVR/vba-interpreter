' DateAdd clamps to month ends; DateDiff counts boundaries crossed, not elapsed periods.
Option Explicit

Sub Main()
    Dim d As Date
    d = #1/31/2024#
    Out DateAdd("m", 1, d), DateAdd("m", 2, d), DateAdd("m", -2, d), DateAdd("yyyy", 1, #2/29/2024#)
    Out DateAdd("d", 30, d), DateAdd("ww", 2, d), DateAdd("q", 1, d), DateAdd("y", 1, d), DateAdd("w", 3, d)
    Out DateAdd("h", 36, d), DateAdd("n", 90, d), DateAdd("s", -1, d), DateAdd("d", 1.7, d)
    Out DateDiff("d", #1/1/2024#, #3/1/2024#), DateDiff("m", #1/31/2024#, #2/1/2024#), DateDiff("yyyy", #12/31/2023#, #1/1/2024#)
    Out DateDiff("d", #3/1/2024#, #1/1/2024#), DateDiff("h", #1/1/2024 11:59:00 PM#, #1/2/2024#), DateDiff("n", #1:00:00 AM#, #1:30:59 AM#)
    Out DateDiff("s", #1:00:00 AM#, #1:01:01 AM#), DateDiff("q", #1/1/2024#, #12/31/2024#), DateDiff("w", #1/1/2024#, #1/31/2024#)
    Out DateDiff("ww", #1/1/2024#, #1/31/2024#), DateDiff("ww", #1/1/2024#, #1/31/2024#, vbMonday), DateDiff("y", #1/1/2024#, #1/3/2024#)
    On Error Resume Next
    Out DateAdd("x", 1, d)
    Out "bad interval", Err.Number
End Sub
