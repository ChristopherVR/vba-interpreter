' Text files are ANSI (Windows-1252): accented letters and the euro sign are one byte each, a
' character the code page lacks is written as ?, and reading maps the bytes back.
Option Explicit

' The bytes of a file, as two-digit hex.
Function Dump(ByVal path As String) As String
    Dim f As Integer, s As String, i As Long, r As String
    f = FreeFile
    Open path For Binary Access Read As #f
    s = Input(LOF(f), #f)
    Close #f
    For i = 1 To Len(s)
        r = r & Right("0" & Hex(Asc(Mid(s, i, 1))), 2)
    Next
    Dump = r
End Function

Sub Main()
    Dim line As String
    Open "u.txt" For Output As #1
    Print #1, "caf" & Chr(233) & " " & Chr(128) & " " & ChrW(&H3A9) & " " & ChrW(&H2019)
    Close #1
    Out Dump("u.txt")
    Open "u.txt" For Input As #1
    Line Input #1, line
    Close #1
    Out Len(line), AscW(Mid(line, 4, 1)), AscW(Mid(line, 6, 1)), AscW(Mid(line, 8, 1)), AscW(Mid(line, 10, 1))
End Sub
