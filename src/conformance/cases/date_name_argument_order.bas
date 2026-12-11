Attribute VB_Name = "Conformance"
Option Explicit
Private trace As String

Public Sub Main()
    Dim result As Variant
    On Error Resume Next
    Err.Clear
    result = MonthName(0, Null)
    Out "month null", Err.Number
    Err.Clear
    result = MonthName(32768, False)
    Out "month invalid range", Err.Number
    Err.Clear
    result = WeekdayName(1, "bad", 8)
    Out "weekday invalid abbreviation", Err.Number
    Err.Clear
    result = WeekdayName(1, "bad", 2147483648#)
    Out "weekday first overflow", Err.Number
    On Error GoTo 0
    trace = ""
    result = WeekdayName(Mark("I", 1), Mark("A", True), Mark("F", 2))
    Out "evaluation order", trace, result
    Out "default abbreviation", WeekdayName(1, , 2)
End Sub

Private Function Mark(ByVal label As String, ByVal value As Variant) As Variant
    trace = trace & label
    Mark = value
End Function
