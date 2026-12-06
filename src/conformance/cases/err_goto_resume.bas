' On Error GoTo with Resume (retry after fixing the cause), Resume Next and Resume to a label.
Option Explicit

Function SafeDivide(ByVal a As Double, ByVal b As Double) As String
    Dim tries As Long
    On Error GoTo repair
    SafeDivide = CStr(a / b)
    Exit Function
repair:
    tries = tries + 1
    Out "  fixing divisor, try", tries, "err", Err.Number
    b = 4
    Resume
End Function

Function SkipBad(ByVal s As String) As String
    Dim parts As Variant, i As Long, total As Double
    parts = Split(s, ",")
    On Error GoTo bad
    For i = 0 To UBound(parts)
        total = total + CDbl(parts(i))
    Next
    SkipBad = "total " & total
    Exit Function
bad:
    Out "  skipping", "[" & parts(i) & "]"
    Resume Next
End Function

Function ToLabel(ByVal n As Long) As String
    On Error GoTo handler
    Dim a(3) As Long
    a(n) = 1
    ToLabel = "stored at " & n
    Exit Function
handler:
    Resume fallback
fallback:
    ToLabel = "fallback, err now " & Err.Number
End Function

Sub Main()
    Out SafeDivide(10, 0)
    Out SkipBad("1,x,2,,3.5")
    Out ToLabel(2), ToLabel(9)
End Sub
