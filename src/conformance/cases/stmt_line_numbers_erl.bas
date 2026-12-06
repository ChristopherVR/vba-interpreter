' Line numbers and labels mix; Erl reports the last line number before the error.
Option Explicit

Sub Main()
    On Error GoTo h
10  Out "line 10"
20  Dim x As Long
30  x = 5
    x = x / 0
40  Out "not reached"
    Exit Sub
h:
    Out "error", Err.Number, "at erl", Erl
    Resume after
after:
    Out "erl after resume", Erl
End Sub
