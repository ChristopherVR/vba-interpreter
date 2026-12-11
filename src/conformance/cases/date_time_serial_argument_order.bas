Attribute VB_Name = "Conformance"
Option Explicit
Private trace As String

Public Sub Main()
    Dim a As Variant, b As Variant, r As Variant
    a = Null
    b = 32768
    On Error Resume Next
    Err.Clear
    r = DateSerial(2024, a, b)
    Out "D", Err.Number
    Err.Clear
    r = TimeSerial(a, b, 0)
    Out "T", Err.Number
    Err.Clear
    r = DateSerial(2024, b, a)
    Out "Dr", Err.Number
    Err.Clear
    r = TimeSerial(b, a, 0)
    Out "Tr", Err.Number
    Err.Clear
    r = DateSerial(a, b, "bad")
    Out "D3", Err.Number
    Err.Clear
    r = TimeSerial(a, b, "bad")
    Out "T3", Err.Number
    Err.Clear
    r = DateSerial(2024, a, "bad")
    Out "D2", Err.Number
    Err.Clear
    r = TimeSerial(a, "bad", 0)
    Out "T2", Err.Number
    On Error GoTo 0
    trace = ""
    r = DateSerial(Mark("Y", 2024), Mark("M", 3), Mark("D", 0))
    Out "date values", trace, Year(r), Month(r), Day(r)
    trace = ""
    r = TimeSerial(Mark("H", 0), Mark("M", 60), Mark("S", 61))
    Out "time values", trace, Hour(r), Minute(r), Second(r)
    r = DateSerial(100, 1, 1)
    Out "minimum year", Year(r), Month(r), Day(r)
    r = DateSerial(9999, 12, 31)
    Out "maximum year", Year(r), Month(r), Day(r)
End Sub

Private Function Mark(ByVal label As String, ByVal part As Integer) As Variant
    trace = trace & label
    Mark = part
End Function
