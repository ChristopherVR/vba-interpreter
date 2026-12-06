' An error travels up through callers without handlers to the first active handler; later code is skipped.
Option Explicit

Sub Level3()
    Out "  level3 start"
    Err.Raise 1001, "Level3", "deep failure"
    Out "  level3 after raise"
End Sub

Sub Level2()
    Out " level2 start"
    Level3
    Out " level2 after call"
End Sub

Function Level1() As String
    On Error GoTo h
    Out "level1 start"
    Level2
    Level1 = "normal"
    Exit Function
h:
    Level1 = "caught " & Err.Number & " from " & Err.Source
End Function

Sub WithOwnHandler()
    On Error GoTo own
    Level2
    Exit Sub
own:
    Out " own handler took", Err.Number
End Sub

Sub Main()
    Out Level1()
    On Error GoTo top
    WithOwnHandler
    Out "Err after callee handled it", Err.Number
    Level2
    Out "not reached"
    Exit Sub
top:
    Out "top handler", Err.Number, Err.Description
End Sub
