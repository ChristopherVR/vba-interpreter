' DateValue, CDate on ISO strings, and IsDate on strings, numbers and dates.
Option Explicit

Sub Main()
    Out CDate("2024-03-15"), DateValue("2024-03-15"), CDate("2024-03-15 13:45:00"), DateValue("2024-03-15 13:45")
    Out CDate("March 15, 2024"), CDate("15 Mar 2024"), CDate("12:30"), CDate(45366.5)
    Out IsDate("2024-03-15"), IsDate("2024-02-30"), IsDate("hello"), IsDate(""), IsDate("12:30")
    Out IsDate(45366), IsDate(#1/1/2000#), IsDate(Empty), IsDate(Null), IsDate("1/1/10000")
    Out Show(DateValue("2024-03-15")), Show(CDate("2024-03-15")), VarType(CDate("2024-03-15"))
    Out CDate("2024-03-15") = #3/15/2024#, CDate("2024-03-15") > CDate("2024-03-14 23:59")
    On Error Resume Next
    Out DateValue("not a date")
    Out "DateValue bad", Err.Number
End Sub
