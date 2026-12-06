' A default member that returns an object: Let evaluates its default member in turn.
Option Explicit

Sub Main()
    Dim a As New CNode, b As New CNode
    a.Name = "a"
    b.Name = "b"
    Set a.NextNode = b
    Dim s As String
    On Error GoTo h
    s = a
    Out "s =", s
    Exit Sub
h:
    Out "error", Err.Number
End Sub
