' A stack class backed by a Collection field: push, pop, peek, count and the error on an empty pop.
Option Explicit

Sub Main()
    Dim s As New CStack
    s.Push 1
    s.Push "two"
    s.Push 3.5
    Out s.Count, s.Peek
    Out s.Pop, s.Pop, s.Count
    s.Push "x"
    Out s.Pop, s.Pop, s.Count, s.IsEmpty
    On Error Resume Next
    Dim v As Variant
    v = s.Pop
    Out "pop on empty", Err.Number, Err.Description
    On Error GoTo 0
    Dim i As Long
    For i = 1 To 5
        s.Push i * i
    Next
    Dim out1 As String
    Do Until s.IsEmpty
        out1 = out1 & s.Pop & " "
    Loop
    Out out1
End Sub
