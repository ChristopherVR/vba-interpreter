' Put and Get in Binary mode: the bytes of each type, little-endian, and reading them back.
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
    Dim i As Integer, l As Long, s As Single, d As Double, c As Currency, t As Date
    Dim b As Boolean, y As Byte, f As String * 3, v As String
    Open "b.bin" For Binary As #1
    i = -2: Put #1, , i
    l = 70000: Put #1, , l
    s = 1.5: Put #1, , s
    d = -0.25: Put #1, , d
    c = 12.3456: Put #1, , c
    t = #1/2/2024 6:00:00 AM#: Put #1, , t
    b = True: Put #1, , b
    y = 200: Put #1, , y
    f = "ab": Put #1, , f
    v = "xyz": Put #1, , v
    Out LOF(1), Loc(1), Seek(1)
    Close #1
    Out Dump("b.bin")
    i = 0: l = 0: s = 0: d = 0: c = 0: t = 0: b = False: y = 0: f = "": v = String(3, " ")
    Open "b.bin" For Binary As #1
    Get #1, , i: Get #1, , l: Get #1, , s: Get #1, , d: Get #1, , c
    Get #1, , t: Get #1, , b: Get #1, , y: Get #1, , f: Get #1, , v
    Out i, l, s, d, c, Format(t, "yyyy-mm-dd hh:nn"), b, y, "[" & f & "]", "[" & v & "]"
    Out EOF(1), Loc(1)
    Close #1
End Sub
