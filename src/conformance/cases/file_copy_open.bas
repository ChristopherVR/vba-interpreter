' FileCopy from a file that is open in each mode.
Option Explicit

Sub Main()
    Dim m As Variant
    Open "src.txt" For Output As #1
    Print #1, "data"
    Close #1
    On Error Resume Next
    For Each m In Array("Input", "Output", "Append", "Binary", "Random", "BinaryRead")
        Err.Clear
        Select Case m
            Case "Input": Open "src.txt" For Input As #1
            Case "Output": Open "src.txt" For Output As #1
            Case "Append": Open "src.txt" For Append As #1
            Case "Binary": Open "src.txt" For Binary As #1
            Case "Random": Open "src.txt" For Random As #1
            Case "BinaryRead": Open "src.txt" For Binary Access Read As #1
        End Select
        FileCopy "src.txt", "dst.txt"
        Out m, Err.Number
        Close
        Err.Clear
        Out m, FileLen("dst.txt"), Err.Number
        Kill "dst.txt"
        Open "src.txt" For Output As #1
        Print #1, "data"
        Close #1
    Next
End Sub
