' EOF of a Binary file is set by a Get that reads past the end, not by reaching it.
Option Explicit

Sub Main()
    Dim i As Integer, l As Long, s As String * 4
    Open "e.bin" For Binary As #1
    Put #1, , "abc"
    Out EOF(1), Loc(1)
    Seek #1, 1
    Out EOF(1)
    Get #1, , i
    Out EOF(1), i, Loc(1)
    l = 99
    Get #1, , l
    Out EOF(1), l, Loc(1), Seek(1)
    Get #1, 1, s
    Out EOF(1), Replace(s, Chr(0), "0"), Loc(1)
    Get #1, 1, i
    Out EOF(1), i
    Close #1
    Open "e.bin" For Random As #1 Len = 2
    Get #1, 1, i
    Out EOF(1), Loc(1)
    Get #1, 2, i
    Out EOF(1), i, Loc(1)
    Get #1, 3, i
    Out EOF(1), i, Loc(1)
    Close #1
End Sub
