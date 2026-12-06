' Resume Next after an error raised in a callee continues after the call, in the handler's procedure.
Option Explicit

Sub Inner()
    Out " inner start"
    Err.Raise 2001
    Out " inner not reached"
End Sub

Sub Middle()
    Out " middle start"
    Inner
    Out " middle not reached"
End Sub

Sub Main()
    On Error GoTo h
    Middle
    Out "after Middle", Err.Number
    Exit Sub
h:
    Out "handler", Err.Number, Err.Source
    Resume Next
End Sub
