' Put and Get of Variants write the VarType first; a variable-length string in a Variant has
' its length too.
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
    Dim v As Variant, w As Variant
    Open "v.bin" For Binary As #1
    v = 5: Put #1, , v
    v = 70000: Put #1, , v
    v = 2.5: Put #1, , v
    v = "hi": Put #1, , v
    v = True: Put #1, , v
    v = Null: Put #1, , v
    v = Empty: Put #1, , v
    v = CCur(1): Put #1, , v
    v = #1/1/2000#: Put #1, , v
    v = CByte(9): Put #1, , v
    Close #1
    Out Dump("v.bin")
    Open "v.bin" For Binary As #1
    Do While Loc(1) < LOF(1)
        Get #1, , w
        Out TypeName(w), Fmt(w)
    Loop
    Close #1
End Sub
