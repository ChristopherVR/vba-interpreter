' Erl gives the last line number executed before the error in the procedure that handles it.
Option Explicit

Sub Inner()
100 Out " inner 100"
110 Err.Raise 2000
120 Out " not reached"
End Sub

Sub Main()
    On Error GoTo h
10  Out "main 10"
20  Inner
30  Out "main 30"
    Exit Sub
h:
    Out "handled", Err.Number, "Erl", Erl
    If Erl = 20 Then Resume Next
End Sub
