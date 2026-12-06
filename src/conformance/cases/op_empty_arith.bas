' Empty acts as 0 in arithmetic and "" in concatenation; result types.
Option Explicit

Sub Main()
    Dim e As Variant
    Out Show(e + 1), Show(e + e), Show(e - 2.5), Show(e * 3), Show(e & "x"), Show(e & e)
    Out Show(e + "5"), Show(e / 1), Show(e \ 1), Show(e ^ 0), Show(-e)
    Out e = 0, e = "", e = False, Len(e), Show(Not e)
    Out Show(e And 1), Show(e Or 1)
    Dim s As String, l As Long, d As Double
    s = e: l = e: d = e
    Out "[" & s & "]", l, d
    e = 5
    e = Empty
    Out IsEmpty(e), VarType(e), TypeName(e)
    Dim u As Variant
    Out Show(u + True), Show(CStr(u)), Show(CLng(u)), Show(CBool(u))
End Sub
