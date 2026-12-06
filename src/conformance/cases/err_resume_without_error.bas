' Resume outside a handler raises 20; Err.Raise with no handler inside a loop stops the loop.
Option Explicit

Sub BadResume()
    On Error GoTo h
    Resume Next
    Exit Sub
h:
    Out " handler got", Err.Number, Err.Description
End Sub

Sub Main()
    BadResume
    Dim i As Long
    On Error GoTo done
    For i = 1 To 10
        If i = 4 Then Err.Raise 3000 + i, , "stop at " & i
        Out "i", i
    Next
done:
    Out "left loop at", i, Err.Number, Err.Description
End Sub
