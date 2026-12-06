' Write # quotes strings, writes #TRUE#, #NULL#, #ERROR n# and #yyyy-mm-dd# dates, and separates
' items with commas; a trailing separator continues the record.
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
    Open "w.txt" For Output As #1
    Write #1, "a", 1, -2.5, True, False, Null, Empty, CVErr(7)
    Write #1, #2/3/2024#, #1:02:03 PM#, #2/3/2024 4:05:06 AM#
    Write #1,
    Write #1, "x";
    Write #1, "y",
    Write #1, "z"
    Write #1, "say ""hi""", "", CCur(3.25), CByte(7)
    Close #1
    Dim f As Integer, line As String
    f = FreeFile
    Open "w.txt" For Input As #f
    Do Until EOF(f)
        Line Input #f, line
        Out "[" & line & "]"
    Loop
    Close #f
    Out Dump("w.txt")
End Sub
