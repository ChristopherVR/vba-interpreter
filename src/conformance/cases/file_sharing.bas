' Opening a file that is already open: allowed for reading, refused for writing.
Option Explicit

Sub Try(ByVal first As String, ByVal second As String)
    On Error Resume Next
    Select Case first
        Case "Input": Open "s.txt" For Input As #1
        Case "Output": Open "s.txt" For Output As #1
        Case "Append": Open "s.txt" For Append As #1
        Case "Binary": Open "s.txt" For Binary As #1
        Case "Random": Open "s.txt" For Random As #1
    End Select
    Select Case second
        Case "Input": Open "s.txt" For Input As #2
        Case "Output": Open "s.txt" For Output As #2
        Case "Append": Open "s.txt" For Append As #2
        Case "Binary": Open "s.txt" For Binary As #2
        Case "Random": Open "s.txt" For Random As #2
    End Select
    Out first, second, Err.Number
    Close
End Sub

Sub Main()
    Open "s.txt" For Output As #1
    Print #1, "data"
    Close #1
    Dim a As Variant, b As Variant
    For Each a In Array("Input", "Output", "Append", "Binary", "Random")
        For Each b In Array("Input", "Output", "Append", "Binary", "Random")
            Try a, b
        Next
    Next
    Out FileLen("s.txt")
End Sub
