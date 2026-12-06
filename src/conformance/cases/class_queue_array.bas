' A circular queue class over a fixed-size array, growing when full.
Option Explicit

Sub Main()
    Dim q As New CQueue
    Dim i As Long, s As String
    For i = 1 To 3
        q.Enqueue i
    Next
    Out q.Dequeue, q.Dequeue
    For i = 4 To 9
        q.Enqueue i
    Next
    Out "count", q.Count, "capacity", q.Capacity
    Do While q.Count > 0
        s = s & q.Dequeue & " "
    Loop
    Out s
End Sub
