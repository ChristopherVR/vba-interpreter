' On Error statements executed inside an active handler do not trap until it is left.
Option Explicit

Sub ResumeNextInHandler()
    On Error GoTo h
    Err.Raise 1001
    Exit Sub
h:
    On Error Resume Next
    Err.Raise 1002
    Out " after second raise", Err.Number
End Sub

Sub MinusOneInHandler()
    On Error GoTo h
    Err.Raise 1003
    Exit Sub
h:
    On Error GoTo -1
    On Error Resume Next
    Err.Raise 1004
    Out " after -1 and raise", Err.Number
End Sub

Sub GotoOtherInHandler()
    On Error GoTo h
    Err.Raise 1005
    Exit Sub
h:
    On Error GoTo h2
    Err.Raise 1006
    Out " not reached"
    Exit Sub
h2:
    Out " h2", Err.Number
End Sub

Sub Main()
    On Error Resume Next
    ResumeNextInHandler
    Out "1:", Err.Number
    Err.Clear
    MinusOneInHandler
    Out "2:", Err.Number
    Err.Clear
    GotoOtherInHandler
    Out "3:", Err.Number
End Sub
