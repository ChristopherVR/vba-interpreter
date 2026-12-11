Attribute VB_Name = "Conformance"
Option Explicit

' Excel 16.0: optional argument coercion precedes the date; enumeration range follows it.
Public Sub Main()
    Dim result As Variant
    On Error Resume Next
    Err.Clear
    result = Weekday(#1/7/2024#)
    Report 0, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,0)
    Report 1, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,2)
    Report 2, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,1.5)
    Report 3, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,7.5)
    Report 4, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,32767)
    Report 5, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,32768)
    Report 6, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,2147483647)
    Report 7, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,2147483648#)
    Report 8, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,Null)
    Report 9, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,"0E10")
    Report 10, Err.Number, result
    Err.Clear
    result = Weekday(#1/7/2024#,"bad")
    Report 11, Err.Number, result
    Err.Clear
    result = Weekday(Null)
    Report 12, Err.Number, result
    Err.Clear
    result = Weekday(Null,9)
    Report 13, Err.Number, result
    Err.Clear
    result = Weekday(Null,32768)
    Report 14, Err.Number, result
    Err.Clear
    result = Weekday(Null,2147483648#)
    Report 15, Err.Number, result
    Err.Clear
    result = Weekday(Null,Null)
    Report 16, Err.Number, result
    Err.Clear
    result = Weekday(Null,"bad")
    Report 17, Err.Number, result
    Err.Clear
    result = Weekday("bad",Null)
    Report 18, Err.Number, result
    Err.Clear
    result = Weekday("bad",9)
    Report 19, Err.Number, result
    Err.Clear
    result = Weekday("bad",2147483648#)
    Report 20, Err.Number, result
    Err.Clear
    result = Weekday(3000000,Null)
    Report 21, Err.Number, result
    Err.Clear
    result = Weekday(3000000,8)
    Report 22, Err.Number, result
    Err.Clear
    result = Weekday(3000000,2147483648#)
    Report 23, Err.Number, result
    Err.Clear
    result = Weekday(Empty,Empty)
    Report 24, Err.Number, result
    Err.Clear
    result = Weekday(False,False)
    Report 25, Err.Number, result
End Sub

Private Sub Report(ByVal id As Long, ByVal code As Long, ByVal result As Variant)
    If code = 0 Then
        Out id, result
    Else
        Out id, "error", code
    End If
End Sub
