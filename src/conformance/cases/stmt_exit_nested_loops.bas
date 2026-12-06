' Exit Do and Exit For leave only the innermost loop of their kind; a flag or GoTo leaves both.
Option Explicit

Sub Main()
    Dim i As Long, j As Long, s As String
    For i = 1 To 3
        For j = 1 To 3
            If j = 2 Then Exit For
            s = s & i & j & " "
        Next
    Next
    Out s, i, j
    s = ""
    i = 0
    Do
        i = i + 1
        j = 0
        Do While True
            j = j + 1
            If j > i Then Exit Do
            s = s & j
        Loop
        s = s & "|"
        If i = 4 Then Exit Do
    Loop
    Out s
    s = ""
    For i = 1 To 5
        Do
            s = s & i
            If i Mod 2 = 0 Then Exit For
            Exit Do
        Loop
        s = s & ","
    Next
    Out s, "exited For from inside Do at", i
    For i = 1 To 9
        For j = 1 To 9
            If i * j = 12 Then GoTo found
        Next
    Next
found:
    Out "first pair with product 12:", i, j
End Sub
