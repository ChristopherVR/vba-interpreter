' GoTo to named labels and line numbers, jumping forward and backward.
Option Explicit

Sub Main()
    Dim n As Long, s As String
again:
    n = n + 1
    s = s & n
    If n < 3 Then GoTo again
    GoTo 200
    s = s & "skipped"
100 s = s & "|100"
    GoTo finish
200 s = s & "|200"
    GoTo 100
finish:
    Out s
    n = 0
10  n = n + 1
20  If n < 4 Then GoTo 10
30  Out "n", n
End Sub
