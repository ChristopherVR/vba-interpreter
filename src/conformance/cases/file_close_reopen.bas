' Close with several numbers, Close with none, Reset, and a file number reused after Close.
Option Explicit

Sub Main()
    Open "1.txt" For Output As #1
    Open "2.txt" For Output As #2
    Open "3.txt" For Output As #3
    Print #1, "one": Print #2, "two": Print #3, "three"
    Close #1, #3
    Out FreeFile
    Open "1.txt" For Append As #1
    Print #1, "more"
    Close
    Out FreeFile, FileLen("1.txt"), FileLen("2.txt"), FileLen("3.txt")
    Open "4.txt" For Output As #4
    Print #4, "four"
    Reset
    Out FreeFile, FileLen("4.txt")
    On Error Resume Next
    Print #4, "x"
    Out Err.Number
End Sub
