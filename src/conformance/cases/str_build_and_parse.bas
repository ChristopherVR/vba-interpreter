' Building strings with & from mixed values and taking them apart with InStr, Mid and Split.
Option Explicit

Function Field(ByVal rec As String, ByVal n As Long) As String
    Dim p As Long, q As Long, i As Long
    p = 1
    For i = 1 To n - 1
        p = InStr(p, rec, ";")
        If p = 0 Then Exit Function
        p = p + 1
    Next
    q = InStr(p, rec, ";")
    If q = 0 Then q = Len(rec) + 1
    Field = Mid(rec, p, q - p)
End Function

Sub Main()
    Dim rec As String
    rec = "id=" & 7 & ";price=" & 2.5 & ";ok=" & True & ";when=" & #3/4/2024# & ";none=" & Empty
    Out rec
    Out Field(rec, 1), Field(rec, 3), Field(rec, 5), "[" & Field(rec, 9) & "]"
    Dim kv As Variant, part As Variant, s As String
    For Each part In Split(rec, ";")
        kv = Split(part, "=")
        s = s & UCase(kv(0)) & ":" & Len(kv(1)) & " "
    Next
    Out s
    Out 1 & 2 + 3, "a" & 1 + 2 & "b", -1 & "", 0.5 & "", 1E+20 & ""
End Sub
