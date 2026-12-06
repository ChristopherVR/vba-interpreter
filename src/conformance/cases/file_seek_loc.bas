' Seek moves the next read or write; Loc and Seek report the position in each mode.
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
    Dim s As String * 2, b As Byte
    Open "k.bin" For Binary As #1
    Put #1, , "abcdef"
    Out Seek(1), Loc(1)
    Seek #1, 3
    Get #1, , s
    Out s, Seek(1), Loc(1)
    Seek #1, 10
    Put #1, , "Z"
    Out LOF(1), Seek(1)
    Get #1, 8, b
    Out b
    Close #1
    Out Dump("k.bin")
    Open "k.bin" For Input As #1
    Out Seek(1), Loc(1)
    Out Input(3, #1), Seek(1), Loc(1)
    Seek #1, 2
    Out Input(2, #1)
    Close #1
    On Error Resume Next
    Open "k.bin" For Binary As #1
    Seek #1, 0
    Out Err.Number, Err.Description
    Close #1
End Sub
