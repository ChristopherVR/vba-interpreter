' Out-of-range conversions: a literal, a constant or a typed variable raises 6 (Overflow), the same
' value held in a Variant raises 13 (Type mismatch) for CDate and 6 for the numeric conversions.
Option Explicit
Const BIG As Double = 3000000

Sub Try(ByVal tag As String, ByVal n As Long)
    Out tag & " " & n
End Sub

Sub Main()
    Dim d As Double, v As Variant, s As String, x As Variant
    d = 3000000
    v = 3000000
    s = "3000000"
    On Error Resume Next
    Err.Clear: x = CDate(3000000): Try "CDate literal", Err.Number
    Err.Clear: x = CDate(BIG): Try "CDate const", Err.Number
    Err.Clear: x = CDate(d): Try "CDate double", Err.Number
    Err.Clear: x = CDate(v): Try "CDate variant", Err.Number
    Err.Clear: x = CDate(-d): Try "CDate negated", Err.Number
    Err.Clear: x = CDate((d)): Try "CDate paren", Err.Number
    Err.Clear: x = CDate(d * 2): Try "CDate expression", Err.Number
    Err.Clear: x = CDate(s): Try "CDate string", Err.Number
    Err.Clear: x = CInt(70000): Try "CInt literal", Err.Number
    Err.Clear: x = CInt(v): Try "CInt variant", Err.Number
    Err.Clear: x = CByte(d): Try "CByte double", Err.Number
    Err.Clear: x = CByte(v): Try "CByte variant", Err.Number
    Err.Clear: x = CLng(s & "000000"): Try "CLng string", Err.Number
    Err.Clear: x = CDate(v * 1): Try "CDate variant expression", Err.Number
End Sub
