' Err is cleared by Resume, Resume Next, On Error statements, Exit Sub and Exit Function after handling.
Option Explicit

Function Handles() As Long
    On Error GoTo h
    Err.Raise 77
    Exit Function
h:
    Handles = Err.Number
End Function

Sub HandlesAndExits()
    On Error GoTo h
    Err.Raise 78
h:
    Out " in handler", Err.Number
End Sub

Function LeavesErr() As Long
    On Error Resume Next
    Err.Raise 79
    LeavesErr = Err.Number
End Function

Sub Main()
    Out "Handles returned", Handles(), "Err after", Err.Number
    HandlesAndExits
    Out "after HandlesAndExits", Err.Number
    Out "LeavesErr returned", LeavesErr(), "Err after", Err.Number
    On Error Resume Next
    Err.Raise 80
    Out "set", Err.Number
    On Error Resume Next
    Out "after On Error Resume Next", Err.Number
    Err.Raise 81
    On Error GoTo 0
    Out "after On Error GoTo 0", Err.Number
    On Error GoTo h
    Err.Raise 82
back:
    Out "after Resume label", Err.Number
    Exit Sub
h:
    Resume back
End Sub
