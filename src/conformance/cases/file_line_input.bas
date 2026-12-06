' Line Input # ends a line at CR or CR LF; a lone LF stays in the line. EOF and Input past end.
Option Explicit

Sub Main()
    Dim line As String, n As Long
    Open "l.txt" For Output As #1
    Print #1, "one" & vbCr & "two" & vbLf & "three" & vbCrLf & "four";
    Close #1
    Open "l.txt" For Input As #1
    Do Until EOF(1)
        Line Input #1, line
        n = n + 1
        Out n, Len(line), Replace(Replace(line, vbCr, "<CR>"), vbLf, "<LF>")
    Loop
    On Error Resume Next
    Line Input #1, line
    Out Err.Number, Err.Description
    Close #1
    Open "empty.txt" For Output As #1
    Close #1
    Open "empty.txt" For Input As #1
    Out EOF(1), LOF(1)
    Close #1
End Sub
