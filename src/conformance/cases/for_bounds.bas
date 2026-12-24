' The end and step of a For loop that failed to start are those of its last run.
Sub Main()
Dim n As Integer, k, p, e
On Error Resume Next
For p = 1 To 2
If p = 1 Then e = 3 Else e = "x"
For n = 1 To e
Out "in", p, Err.Number, n: Err.Clear: k = k + 1: If k > 9 Then Exit For
Next
Out "a", Err.Number, n: Err.Clear
Next
Dim v
For p = 1 To 2
If p = 1 Then e = 3 Else e = "x"
For v = 1 To e
Out "in", p, Err.Number, v: Err.Clear: k = k + 1: If k > 20 Then Exit For
Next
Out "b", Err.Number, v: Err.Clear
Next
End Sub
