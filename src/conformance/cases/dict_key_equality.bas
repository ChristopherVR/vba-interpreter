' Key identity across subtypes: a Single against Double, Currency and Decimal keys, Empty against "" and every numeric zero, Nothing.
Option Explicit

Private Function Has(ByVal mode As Long, ByVal key As Variant, ByVal probe As Variant) As String
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    On Error GoTo F
    d.CompareMode = mode
    d.Add key, 1
    Has = CStr(d.Exists(probe))
    Exit Function
F:
    Has = "err " & Err.Number
End Function

Private Function HasO(ByVal key As Variant, ByVal probe As Variant) As String
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.Add key, 1
    HasO = CStr(d.Exists(probe))
End Function

Sub Main()
    Out "numbers", Has(0, "", 0), Has(0, 800, "800"), Has(0, 16777217, 16777216), Has(0, CDbl(1) / 3, CSng(1 / 3)), Has(0, 1E+300, 1E+301), Has(0, 3.4E+38, 3.4E+38)
    Out "exact", Has(0, 1E-50, 0), Has(0, 1E-50, 1E-60), Has(0, 2147483647, 2147483648#), Has(0, 1E+20, 1E+20 + 1E+10), Has(0, CDec("79228162514264337593543950335"), 1)
    Out "single", Has(0, 16777217, CSng(16777216)), Has(0, CSng(16777216), 16777217), Has(0, CSng(0.1), CCur(0.1)), Has(0, CSng(0.1), CDec(0.1)), Has(0, CSng(0.1), 0.1), Has(0, CDbl(CSng(0.1)), 0.1)
    Out "empty", Has(0, Empty, CSng(0)), Has(0, Empty, CCur(0)), Has(0, Empty, False), Has(0, Empty, CDec(0)), Has(0, CSng(0), Empty), Has(0, False, Empty), Has(0, Empty, 1E-50), Has(0, Null, "")
    Out "nothing", HasO(Nothing, Empty), HasO(Nothing, 0), HasO(Empty, Nothing), HasO(Nothing, Nothing)
    Out "text", Has(1, ChrW(339), "oe"), Has(1, ChrW(338), "OE"), Has(1, ChrW(254), "th"), Has(1, ChrW(198), "ae"), Has(1, ChrW(&H133), "ij"), Has(1, ChrW(&HFB00), "ff")
    Out "text 2", Has(1, "SS", ChrW(223)), Has(1, ChrW(223) & "s", "sss"), Has(1, "ssss", ChrW(223) & ChrW(223)), Has(1, ChrW(&H1E9E), "ss"), Has(1, ChrW(&H1C4), ChrW(&H1C6)), Has(1, ChrW(&H1C5), ChrW(&H1C6))
    Out "text 3", Has(1, ChrW(181), ChrW(&H3BC)), Has(1, ChrW(&H3BC), ChrW(&H39C)), Has(1, ChrW(&H17F), "s"), Has(1, ChrW(255), ChrW(&H178)), Has(1, ChrW(&H13A0), ChrW(&HAB70)), Has(1, ChrW(&H1F80), ChrW(&H1F88))
    Out "text 4", Has(1, ChrW(&H2126), ChrW(&H3C9)), Has(1, ChrW(&H2160), "I"), Has(1, ChrW(&H24D0), ChrW(&H24B6)), Has(1, ChrW(&H10A0), ChrW(&H2D00)), Has(1, "a b", "a" & ChrW(160) & "b"), Has(1, "1", 1)
    Out "modes", Has(2, ChrW(223), "ss"), Has(2, ChrW(&HFF21), "A"), Has(2, "a", "A"), Has(1033, ChrW(223), "ss"), Has(1055, "i", "I"), Has(1055, "i", ChrW(&H130))
    Dim e As Object
    Set e = CreateObject("Scripting.Dictionary")
    e.Add "", "s"
    e.Add 0, "n"
    Out "both", e.Count, e(Empty), e.Exists(Empty)
    On Error Resume Next
    e.Add Empty, "e"
    Out "add empty", Err.Number, e.Count
    Err.Clear
    e.Remove Empty
    Out "remove empty", Err.Number, e.Count, e.Exists(""), e.Exists(0)
End Sub
