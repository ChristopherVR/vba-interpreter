' Output truncates, Append adds to the end, and opening for Append creates the file.
Option Explicit

Sub Main()
    Dim line As String
    Open "a.txt" For Output As #1
    Print #1, "first"
    Close #1
    Open "a.txt" For Append As #1
    Print #1, "second"
    Out LOF(1), Loc(1), Seek(1)
    Close #1
    Open "a.txt" For Output As #1
    Print #1, "third"
    Close #1
    Open "a.txt" For Append As #1
    Print #1, "fourth"
    Close #1
    Open "new.txt" For Append As #1
    Write #1, 1
    Close #1
    Open "a.txt" For Input As #1
    Do Until EOF(1)
        Line Input #1, line
        Out line
    Loop
    Close #1
    Out FileLen("new.txt")
End Sub
