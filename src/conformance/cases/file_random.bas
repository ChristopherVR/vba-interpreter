' Random files: fixed-length records of a user-defined type, Put and Get by record number,
' records past the end, Loc and LOF.
Option Explicit

Type Person
    Id As Integer
    Name As String * 6
    Score As Double
End Type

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
    Dim p As Person, q As Person, i As Long
    Open "r.dat" For Random As #1 Len = Len(p)
    Out Len(p), LOF(1)
    For i = 1 To 3
        p.Id = i
        p.Name = Choose(i, "Ann", "Bob", "Carolyn")
        p.Score = i * 1.5
        Put #1, i, p
    Next
    Out LOF(1), Loc(1)
    Get #1, 2, q
    Out q.Id, "[" & Replace(q.Name, Chr(0), "0") & "]", q.Score, Loc(1)
    Get #1, , q
    Out q.Id, "[" & Replace(q.Name, Chr(0), "0") & "]", q.Score, Loc(1)
    p.Id = 9: p.Name = "Zed": p.Score = 0
    Put #1, 5, p
    Out LOF(1)
    Get #1, 4, q
    Out q.Id, "[" & Replace(q.Name, Chr(0), "0") & "]", q.Score
    Close #1
    Out Dump("r.dat")
End Sub
