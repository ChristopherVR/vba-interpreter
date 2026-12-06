' Recursive GoSub runs out of stack space (error 28) instead of growing without bound.
Option Explicit

Sub Main()
    Dim n As Long
    On Error GoTo h
again:
    n = n + 1
    If n > 2000000 Then
        Out "no limit up to", n
        Exit Sub
    End If
    GoSub again
    Exit Sub
h:
    Out "error", Err.Number, "deep", IIf(n > 1000, "over 1000", "under 1000")
End Sub
