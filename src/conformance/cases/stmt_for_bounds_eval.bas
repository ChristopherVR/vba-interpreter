' For evaluates its start, end and step once; a zero step loops until Exit For.
Option Explicit
Private log As String

Function V(ByVal tag As String, ByVal n As Long) As Long
    log = log & tag
    V = n
End Function

Sub Main()
    Dim i As Long, n As Long
    For i = V("a", 1) To V("b", 3) Step V("c", 1)
        n = n + 1
    Next
    Out log, n
    n = 0
    For i = 1 To 5 Step 0
        n = n + 1
        If n = 4 Then Exit For
    Next
    Out "zero step", n, i
    Dim d As Double, cnt As Long
    For d = 0 To 1 Step 0.1
        cnt = cnt + 1
    Next
    Out "tenths", cnt, d
End Sub
