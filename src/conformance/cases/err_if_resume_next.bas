' With Resume Next, an error in an If condition continues into the Then branch; in loops it moves on.
Option Explicit

Function Boom() As Boolean
    Err.Raise 6
End Function

Sub Main()
    On Error Resume Next
    Dim x As Long
    If 1 / x > 0 Then
        Out "entered Then after error", Err.Number
    Else
        Out "entered Else"
    End If
    Err.Clear
    If Boom() Then Out "single-line Then after error" Else Out "single-line Else"
    Err.Clear
    Do While Boom()
        Out "loop body after error in condition"
        Exit Do
    Loop
    Err.Clear
    Select Case 1 / x
        Case 1: Out "case 1"
        Case Else: Out "case else"
    End Select
    Out "after Select", Err.Number
    Err.Clear
    Dim i As Long, s As String
    For i = 1 To 3
        s = s & (10 \ (2 - i)) & ";"
    Next
    Out "loop", s, Err.Number
    Err.Clear
    Dim v As Variant
    For Each v In Array(1, "x", 3)
        s = CStr(v * 2)
        Out "item", v, s
    Next
    Err.Clear
    With New Collection
        .Add 1, "a"
        .Add 2, "a"
        Out "with body continued", .Count, Err.Number
    End With
End Sub
