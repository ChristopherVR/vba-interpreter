' Width # wraps Print # output at a column; Width 0 turns wrapping off.
Option Explicit

Sub Main()
    Dim line As String
    Open "wd.txt" For Output As #1
    Width #1, 5
    Print #1, "abcdefghij"
    Print #1, "ab"; "cd"; "ef"
    Width #1, 0
    Print #1, "abcdefghij"
    Close #1
    Open "wd.txt" For Input As #1
    Do Until EOF(1)
        Line Input #1, line
        Out "[" & line & "]"
    Loop
    Close #1
End Sub
