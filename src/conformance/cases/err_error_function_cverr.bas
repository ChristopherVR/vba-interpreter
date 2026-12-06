' Error() and Error$() give messages for numbers; CVErr makes Error values that IsError detects.
Option Explicit

Function SafeSqr(ByVal x As Double) As Variant
    If x < 0 Then
        SafeSqr = CVErr(2036)
    Else
        SafeSqr = Sqr(x)
    End If
End Function

Sub Main()
    Out Error(5), "|", Error$(9), "|", Error(13), "|", Error(91)
    Out Error(11), "|", Error(6), "|", Error(7), "|", Error(53)
    Out Error(1000), "|", Error(0) = "", "|", Error(424), "|", Error(438)
    Dim v As Variant
    v = SafeSqr(-1)
    Out IsError(v), VarType(v), TypeName(v), CStr(v)
    v = SafeSqr(16)
    Out IsError(v), v
    Dim e As Variant
    e = CVErr(5)
    Out e = CVErr(5), CLng(e), IsError(e), IsError(5)
    On Error Resume Next
    Dim d As Double
    d = e + 1
    Out "arithmetic on an Error value", Err.Number
    Err.Clear
    Out Error()
End Sub
