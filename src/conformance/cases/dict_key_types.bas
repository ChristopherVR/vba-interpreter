' Key identity: numbers of different subtypes, strings against numbers, dates, Booleans, Empty, Null and Error keys.
Option Explicit

Private Function Has(ByVal key As Variant, ByVal probe As Variant) As String
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    On Error GoTo F
    d.Add key, 1
    Has = CStr(d.Exists(probe))
    Exit Function
F:
    Has = "err " & Err.Number
End Function

Sub Main()
    Out "int-long", Has(1, 1&), Has(1&, 1)
    Out "int-double", Has(1, 1#), Has(1#, 1)
    Out "int-single", Has(1, 1!)
    Out "int-currency", Has(1, CCur(1)), Has(CCur(1), 1)
    Out "int-decimal", Has(1, CDec(1)), Has(CDec(1), 1#)
    Out "int-byte", Has(1, CByte(1))
    Out "fraction", Has(1.5, CSng(1.5)), Has(1.5, CCur(1.5)), Has(0.1, CSng(0.1)), Has(CCur(0.1), 0.1), Has(CDec(0.1), 0.1)
    Out "big", Has(2147483648#, CDec(2147483648#)), Has(1E+20, CDec("100000000000000000000")), Has(4294967297#, 1)
    Out "string-number", Has(1, "1"), Has("1", 1)
    Out "bool", Has(True, -1), Has(-1, True), Has(False, 0), Has(True, "True"), Has(True, 1)
    Out "date", Has(#1/1/2000#, 36526), Has(36526, #1/1/2000#), Has(#1/1/2000#, "2000-01-01")
    Out "empty", Has(Empty, Empty), Has(Empty, ""), Has(Empty, 0), Has("", Empty), Has(0, Empty)
    Out "null", Has(Null, Null), Has(Null, Empty), Has(Null, 0)
    Out "error", Has(CVErr(5), CVErr(5)), Has(CVErr(5), 5), Has(CVErr(5), CVErr(6))
    Out "zero", Has(0#, -0#), Has(0, -0#)
    Out "string", Has("abc", "ABC"), Has("abc", "abc "), Has("", "")
    Dim d As Object, k As Variant
    Set d = CreateObject("Scripting.Dictionary")
    d.Add 1, "int"
    d(1#) = "double"
    d.Add CCur(2), "cur"
    d.Add "2", "str"
    d.Add #1/2/2000#, "date"
    d.Add True, "bool"
    d.Add Empty, "empty"
    d.Add Null, "null"
    For Each k In d.Keys
        Out TypeName(k), Fmt(k), d(k)
    Next
    Out d.Count
End Sub
