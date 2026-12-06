' Asc, AscW, Chr and ChrW, including characters outside ASCII created with ChrW.
Option Explicit

Sub Main()
    Out Asc("A"), Asc("abc"), Asc(" "), Chr(65), Chr(97) & Chr(98), Asc(Chr(200)), AscW("Z")
    Dim e As String
    e = ChrW(233)
    Out AscW(e), Len(e), AscW(ChrW(8364)), Asc(ChrW(8364)), AscW(ChrW(&H263A))
    Out Len(ChrW(65) & ChrW(66)), ChrW(72) & ChrW(105)
    Out Show(Chr(65)), Show(Chr$(66)), Show(ChrW$(67))
    Dim i As Long, s As String
    For i = 0 To 25 Step 5
        s = s & Chr(Asc("a") + i)
    Next
    Out s
    Out AscW(ChrW(-1)), AscW(ChrW(65535))
    On Error Resume Next
    Out Asc("")
    Out "Asc of empty", Err.Number
    Err.Clear
    Out Chr(256)
    Out "Chr 256", Err.Number
    Err.Clear
    Out ChrW(70000)
    Out "ChrW 70000", Err.Number
End Sub
