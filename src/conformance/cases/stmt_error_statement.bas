' The Error statement raises a run-time error by number; the last one is left unhandled.
Option Explicit

Sub Main()
    On Error Resume Next
    Error 11
    Out Err.Number, Err.Description
    Err.Clear
    Error 1000
    Out Err.Number, Err.Description
    On Error GoTo 0
    Error 9
End Sub
