Attribute VB_Name = "Conformance"
Option Explicit

Public Sub Main()
    Dim i As Variant, s As String, x As Double
    On Error Resume Next
    For Each i In Array(8, 9, 10, 11, 12, 13, 14, 32, 133, 160, 5760, 6158, 8192, 8199, 8202, 8203, 8232, 8233, 8239, 8287, 12288, 65279, 65533)
        s = ChrW(i) & "2.5" & ChrW(i)
        Err.Clear
        x = CDbl(s)
        If Err.Number = 0 Then
            Out i, x, IsNumeric(s)
        Else
            Out i, Err.Number, IsNumeric(s)
        End If
    Next i
    s = ChrW(8239) & "3.5" & ChrW(8199)
    Out "integer", CLng(s)
    Out "currency", CCur(s)
    s = "2" & ChrW(8199) & "5"
    Out "embedded", IsNumeric(s)
    Out "blank", IsNumeric(ChrW(8199))
End Sub
