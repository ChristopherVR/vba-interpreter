' Print # lays out items as Debug.Print does: zones, Spc, Tab, ; and , and the column that a
' trailing separator leaves for the next Print #.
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
    Open "p.txt" For Output As #1
    Print #1, "a"; "b", "c"
    Print #1, 1; -2; 3.5; True; Null; Empty
    Print #1, Spc(3); "x"; Tab(10); "y"; Tab(2); "z"
    Print #1, "start";
    Print #1, "-cont",
    Print #1, "zone"
    Print #1,
    Print #1, #1/2/2024#; #1:30:00 PM#
    Print #1, CCur(1.5); CDec(2.25); CSng(0.1); 1E+20
    Print #1, Tab; "t"
    Print #1, "end"
    Close #1
    Out Dump("p.txt")
    Out FileLen("p.txt")
End Sub
