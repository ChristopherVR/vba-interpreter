' Optional ByRef parameters write back when passed and are harmless when omitted; IsMissing after assignment.
Option Explicit

Function Divide(ByVal a As Long, ByVal b As Long, Optional ByRef remainder As Variant) As Long
    Divide = a \ b
    If Not IsMissing(remainder) Then remainder = a Mod b
End Function

Sub Parse(ByVal s As String, Optional ByRef ok As Boolean, Optional ByRef value As Long = -1)
    ok = IsNumeric(s)
    If ok Then value = CLng(s)
End Sub

Function Touch(Optional v As Variant) As String
    Touch = CStr(IsMissing(v))
    v = 1
    Touch = Touch & " then " & CStr(IsMissing(v))
End Function

Sub Main()
    Dim r As Variant, q As Long
    q = Divide(17, 5, r)
    Out q, r
    Out Divide(9, 2)
    Dim ok As Boolean, v As Long
    Parse "42", ok, v
    Out ok, v
    v = 7
    Parse "x", ok, v
    Out ok, v
    Parse "13"
    Out "omitted outputs are fine"
    Out Touch(), Touch(5)
End Sub
