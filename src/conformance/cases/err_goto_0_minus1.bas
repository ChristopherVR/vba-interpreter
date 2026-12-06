' On Error GoTo 0 disables the handler; On Error GoTo -1 ends the active handler so a new one can trap.
Option Explicit

Sub TwoHandlersWithReset()
    On Error GoTo first
    Err.Raise 100
    Exit Sub
first:
    Out " first handler", Err.Number
    On Error GoTo -1
    Out " after -1, Err is", Err.Number
    On Error GoTo second
    Err.Raise 200
    Exit Sub
second:
    Out " second handler", Err.Number
End Sub

Sub TwoHandlersWithoutReset()
    On Error GoTo first
    Err.Raise 100
    Exit Sub
first:
    Out " first handler", Err.Number
    On Error GoTo second
    Err.Raise 200
    Exit Sub
second:
    Out " second handler (not reached)"
End Sub

Sub Main()
    TwoHandlersWithReset
    On Error Resume Next
    TwoHandlersWithoutReset
    Out "propagated", Err.Number
    Err.Clear
    On Error GoTo 0
    Out "handler disabled; next error is unhandled"
    Dim a() As Long
    Out UBound(a)
End Sub
