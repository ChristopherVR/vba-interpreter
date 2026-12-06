' Locals are terminated when a procedure is left by an unhandled error, before the caller's handler runs.
Option Explicit

Sub Fails()
    Dim t As CT
    Set t = New CT
    t.Tag = "local of Fails"
    Err.Raise 5
End Sub

Sub Main()
    On Error GoTo h
    Fails
    Exit Sub
h:
    Out "handler", Err.Number
End Sub
