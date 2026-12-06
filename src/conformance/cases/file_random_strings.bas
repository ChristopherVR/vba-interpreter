' Random records holding a variable-length string and a Variant: the 2-byte length and the
' VarType inside the record, and what a record too short for its data does.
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
    Dim s As String, v As Variant
    Open "s.dat" For Random As #1 Len = 10
    s = "hello": Put #1, 1, s
    v = "ok": Put #1, 2, v
    v = 7: Put #1, 3, v
    Close #1
    Out Dump("s.dat")
    Open "s.dat" For Random As #1 Len = 10
    Get #1, 1, s: Get #1, 2, v
    Out "[" & s & "]", TypeName(v), v
    On Error Resume Next
    s = "this is far too long"
    Put #1, 4, s
    Out Err.Number, Err.Description
    Err.Clear
    Put #1, 0, s
    Out Err.Number, Err.Description
    Close #1
End Sub
