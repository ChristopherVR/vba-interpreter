VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CParser"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Errors As Long

Public Function ParseAll(ByVal s As String) As String
    Dim parts As Variant, i As Long, total As Long
    parts = Split(s, ";")
    On Error GoTo bad
    For i = 0 To UBound(parts)
        total = total + CLng(parts(i))
    Next
    ParseAll = "sum " & total
    Exit Function
bad:
    Errors = Errors + 1
    Resume Next
End Function

Public Function Strict(ByVal s As String) As Long
    If Not IsNumeric(s) Then Err.Raise vbObjectError + 7, "CParser.Strict", "not a number: " & s
    Strict = CLng(s)
End Function
