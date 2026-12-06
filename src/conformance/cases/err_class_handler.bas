' Errors inside class methods with their own handlers, errors from Class_Initialize and from properties.
Option Explicit

Sub Main()
    Dim p As CParser
    Set p = New CParser
    Out p.ParseAll("1;2;x;4")
    Out "errors seen", p.Errors
    On Error Resume Next
    Dim n As Long
    n = p.Strict("7")
    Out "strict ok", n, Err.Number
    n = p.Strict("seven")
    Out "strict failed", n, Err.Number, Err.Description
    Err.Clear
    Dim b As CBroken
    Set b = New CBroken
    Out "Class_Initialize error", Err.Number, b Is Nothing
End Sub
