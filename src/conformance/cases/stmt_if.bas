' Block If, ElseIf chains, nesting and single-line If with several statements and Else.
Option Explicit

Function Grade(ByVal n As Long) As String
    If n >= 90 Then
        Grade = "A"
    ElseIf n >= 80 Then
        Grade = "B"
    ElseIf n >= 70 Then
        Grade = "C"
    Else
        Grade = "F"
    End If
End Function

Sub Main()
    Out Grade(95), Grade(85), Grade(70), Grade(10)
    Dim i As Long
    For i = 1 To 4
        If i Mod 2 = 0 Then Out i, "even": Out "  again" Else Out i, "odd": Out "  odd again"
    Next
    Dim x As Long
    x = 3
    If x > 1 Then If x > 2 Then Out "both" Else Out "inner else"
    If x > 5 Then Out "big"
    If x Then Out "nonzero is true"
    If Not x Then Out "not 3 is -4, true too"
    If x = 3 Then
        If x < 2 Then
            Out "no"
        Else
            Out "nested else"
        End If
    End If
    If x = 3 Then x = 4: Out "x now", x
    If False Then Else Out "empty then"
End Sub
