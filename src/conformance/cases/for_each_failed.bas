' A For Each that fails to start under Resume Next runs its body once.
Function F(k)
Select Case k
Case 1: Set F = Nothing
Case 2: F = Empty
Case 3: F = Null
Case 4: F = 5
Case 5: Set F = New K
End Select
End Function
Sub Main()
Dim e, i, u() As Long, o As Object, c As Collection
On Error Resume Next
For i = 1 To 5
Err.Clear
For Each e In F(i)
Out "in", Err.Number
Next
Out i, Err.Number
Next
Err.Clear
For Each e In u
Out "in", Err.Number: Err.Clear
Next
Out "u", Err.Number: Err.Clear
For Each e In o
Out "in", Err.Number: Err.Clear
Next
Out "o", Err.Number: Err.Clear
For Each e In c
Out "in", Err.Number: Err.Clear
Next
Out "c", Err.Number: Err.Clear
End Sub
