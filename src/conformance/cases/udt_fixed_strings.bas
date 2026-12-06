' Fixed-length strings pad with spaces and truncate on assignment, inside and outside UDTs.
Option Explicit

Private Type TRecord
    Code As String * 4
    Label As String * 8
End Type

Sub Main()
    Dim s As String * 6
    Out "starts as NULs", Len(s), Asc(s), s = String(6, 0)
    s = "ab"
    Out "[" & s & "]", Len(s)
    s = "abcdefghij"
    Out "[" & s & "]"
    s = ""
    Out "[" & s & "]"
    Dim r As TRecord
    r.Code = "X1"
    r.Label = "a label that is long"
    Out "[" & r.Code & "]", "[" & r.Label & "]", Len(r.Code & r.Label)
    Out "[" & Trim(r.Code) & "]", r.Code = "X1  ", r.Code = "X1"
    Dim v As Variant
    v = r.Code
    Out TypeName(v), Len(v)
End Sub
