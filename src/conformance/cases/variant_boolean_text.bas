Attribute VB_Name = "Conformance"
Option Explicit

Public Sub Main()
    Dim s As Variant
    For Each s In Array("True", "fAlSe", "#TRUE#", "#FALSE#", "#true#", " true ", "True ", vbTab & "false", ChrW(160) & "true", " #TRUE#", "#FALSE# ", " 1 ", ChrW(8239) & "0")
        CheckCoercion s
        CheckNot s
    Next s
    CheckCoercion ChrW(65279) & "true"
    CheckCoercion "tr" & ChrW(173) & "ue"
    CheckCoercion "false" & ChrW(0)
    CheckCoercion ChrW(8203) & "true"
End Sub

Private Sub CheckCoercion(ByVal s As String)
    Dim b As Boolean
    On Error Resume Next
    b = CBool(s)
    Out "explicit", Err.Number, b

    b = False
    Err.Clear
    b = s
    Out "implicit", Err.Number, b
End Sub

Private Sub CheckNot(ByVal s As Variant)
    Dim b As Variant
    b = Empty
    On Error Resume Next
    b = Not s
    Out "not", Err.Number, b
End Sub
