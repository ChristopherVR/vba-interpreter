' Loc and Seek of sequential files: Output, Append and Input, before and after 128 bytes.
Option Explicit

Sub Main()
    Open "q.txt" For Output As #1
    Out "out", Loc(1), Seek(1)
    Print #1, String(100, "a");
    Out "out", Loc(1), Seek(1)
    Print #1, String(100, "b");
    Out "out", Loc(1), Seek(1)
    Print #1, String(200, "c");
    Out "out", Loc(1), Seek(1), LOF(1)
    Close #1
    Open "q.txt" For Append As #1
    Out "app", Loc(1), Seek(1), LOF(1)
    Print #1, String(130, "d");
    Out "app", Loc(1), Seek(1), LOF(1)
    Close #1
    Dim s As String
    Open "q.txt" For Input As #1
    Out "in", Loc(1), Seek(1)
    s = Input(1, #1)
    Out "in", Loc(1), Seek(1)
    s = Input(200, #1)
    Out "in", Loc(1), Seek(1)
    s = Input(200, #1)
    Out "in", Loc(1), Seek(1), EOF(1)
    s = Input(129, #1)
    Out "in", Loc(1), Seek(1), EOF(1)
    Close #1
End Sub
