' Static locals keep their values between calls; a Static Sub makes every local static.
Option Explicit

Function NextId() As Long
    Static n As Long
    n = n + 1
    NextId = n
End Function

Static Sub Accumulate(ByVal x As Long)
    Dim total As Long
    Dim calls As Integer
    total = total + x
    calls = calls + 1
    Out "total", total, "calls", calls
End Sub

Function NotStatic() As Long
    Dim n As Long
    n = n + 1
    NotStatic = n
End Function

Sub Main()
    Out NextId(), NextId(), NextId()
    Accumulate 5
    Accumulate 7
    Accumulate -2
    Out NotStatic(), NotStatic()
    Dim i As Long
    For i = 1 To 3
        Static seen As String
        seen = seen & i
    Next
    Out seen
End Sub
