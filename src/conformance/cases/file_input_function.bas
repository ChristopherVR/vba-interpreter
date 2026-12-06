' The Input function reads characters, including commas, quotes and line ends; past the end it
' raises Input past end of file.
Option Explicit

Sub Main()
    Open "i.txt" For Output As #1
    Print #1, "a,""b""" & vbCrLf & "c";
    Close #1
    Open "i.txt" For Input As #1
    Dim a As String, b As String
    a = Input(4, #1)
    b = Input(3, 1)
    Out a, Replace(b, vbCrLf, "<CRLF>"), EOF(1)
    Out Input(1, #1), EOF(1)
    On Error Resume Next
    Out Input(1, #1)
    Out Err.Number, Err.Description
    Close #1
End Sub
