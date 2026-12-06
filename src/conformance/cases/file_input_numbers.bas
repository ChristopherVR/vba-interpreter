' The type Input # gives a number in a Variant, and what a typed number variable gets from a
' field that is not a number.
Option Explicit

Sub Main()
    Open "n.txt" For Output As #1
    Print #1, "32767,32768,2147483648,2.12345,2.1234,1.5e2,&HFFFF,&H10000,&O17,.5,-1.25,1D2,99999999999999999999,12abc, 7 8"
    Print #1, "12abc,""34"",#TRUE#,  ,x"
    Close #1
    Dim v As Variant, i As Long, n As Long, d As Double, k As Integer
    Open "n.txt" For Input As #1
    For i = 1 To 15
        Input #1, v
        Out i, TypeName(v), Fmt(v)
    Next
    On Error Resume Next
    Input #1, n
    Out "a", Err.Number, n
    Err.Clear
    Input #1, n
    Out "b", Err.Number, n
    Err.Clear
    Input #1, k
    Out "c", Err.Number, k
    Err.Clear
    Input #1, d
    Out "d", Err.Number, d
    Err.Clear
    Input #1, d
    Out "e", Err.Number, d
    Close #1
End Sub
