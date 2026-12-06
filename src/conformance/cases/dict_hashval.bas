' HashVal: strings hash their code units (folded in text mode), numbers their Single value (0 from 1E7 up), Empty, Null and Nothing hash to 0.
Option Explicit

Private Function HV(ByVal mode As Long, ByVal key As Variant) As String
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    On Error GoTo F
    d.CompareMode = mode
    HV = CStr(d.HashVal(key))
    Exit Function
F:
    HV = "err " & Err.Number
End Function

Sub Main()
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    Out TypeName(d.HashVal("a")), d.HashVal("a"), d.HashVal("b"), d.HashVal("A"), d.HashVal("ab"), d.HashVal("ba"), d.HashVal("abc"), d.HashVal("")
    Out d.HashVal(String(55, "a")), d.HashVal(ChrW(&H8000)), d.HashVal(ChrW(&HFFFF))
    Out d.HashVal(0), d.HashVal(1), d.HashVal(2), d.HashVal(1000), d.HashVal(1.5), d.HashVal(-1), d.HashVal(True), d.HashVal(-0#)
    Out d.HashVal(Empty), d.HashVal(Null), d.HashVal(Nothing), d.HashVal(CCur(1)), d.HashVal(#1/1/2000#), d.HashVal(CDec(5)), d.HashVal(CByte(7))
    Out d.HashVal(0.1), d.HashVal(CSng(0.1)), d.HashVal(123.456), d.HashVal(-0.5), d.HashVal(1E-50), d.HashVal(65536), d.HashVal(-100000)
    Out d.HashVal(9999999), d.HashVal(10000000), d.HashVal(16777216), d.HashVal(2147483647), d.HashVal(1E+20), d.HashVal(-2147483648#)
    Out d.HashVal(CVErr(5)), HV(0, Array(1))
    Out HV(1, "a"), HV(1, "A"), HV(1, ChrW(223)), HV(1, "ss"), HV(1, ChrW(201)), HV(1, ChrW(&H3A3)), HV(1, ChrW(198)), HV(1, ChrW(&H130)), HV(1, ChrW(&HFF21)), HV(1, 1)
    Out HV(2, "A"), HV(5, "A")
End Sub
