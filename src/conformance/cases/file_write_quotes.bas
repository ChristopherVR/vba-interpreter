' Write # doubles quotes inside strings; what Input # makes of them, and of other quoted text.
Option Explicit

Sub Main()
    Dim a As String, b As String, c As String, v As Variant
    Open "q.txt" For Output As #1
    Write #1, "say ""hi""", "x"
    Print #1, """a""b"",c"
    Print #1, """unterminated"
    Close #1
    Open "q.txt" For Input As #1
    Input #1, a, b
    Out "[" & a & "]", "[" & b & "]"
    Input #1, a, b
    Out "[" & a & "]", "[" & b & "]"
    Input #1, v
    Out "[" & v & "]", EOF(1)
    Close #1
End Sub
