' Input # into typed variables: String takes the field as text, numbers convert, and a field
' that does not convert raises Type mismatch.
Option Explicit

Sub Main()
    Open "t.txt" For Output As #1
    Write #1, "abc", 42, 3.75, True, #3/4/2024#
    Print #1, "  spaced  , 12 ,x y z"
    Print #1, "1,2"
    Print #1, "notanumber"
    Close #1
    Dim s As String, n As Long, d As Double, b As Boolean, t As Date
    Dim a As String, k As Integer, c As String
    Open "t.txt" For Input As #1
    Input #1, s, n, d, b, t
    Out s, n, d, b, Format(t, "yyyy-mm-dd")
    Input #1, a, k, c
    Out "[" & a & "]", k, "[" & c & "]"
    Input #1, s, s
    Out s
    On Error Resume Next
    Input #1, n
    Out Err.Number, n
    Close #1
End Sub
