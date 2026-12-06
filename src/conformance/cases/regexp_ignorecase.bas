' IgnoreCase folds with VBScript's own casing table: Turkish dotted I, final sigma, long s, the Kelvin sign and the letters Unicode added later are not JavaScript's.
Option Explicit

' "1" when a case-insensitive pattern of the first character matches the second, for each pair.
Private Function Pairs(ParamArray codes() As Variant) As String
    Dim re As Object, i As Long, s As String
    Set re = CreateObject("VBScript.RegExp")
    re.IgnoreCase = True
    For i = 0 To UBound(codes) Step 2
        re.Pattern = "^\u" & Right$("000" & Hex$(codes(i)), 4) & "$"
        If re.Test(ChrW(codes(i + 1))) Then s = s & "1" Else s = s & "0"
    Next
    Pairs = s
End Function

Private Function Probe(ByVal pattern As String, ByVal subject As String) As String
    Dim re As Object, ms As Object
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = pattern
    re.IgnoreCase = True
    re.Global = True
    Set ms = re.Execute(subject)
    If ms.Count = 0 Then Probe = "none" Else Probe = ms.Count & "@" & ms(0).FirstIndex & ":" & ms(0).Length
End Function

Sub Main()
    Out "ascii", Pairs(&H61, &H41, &H41, &H61, &H7A, &H5A, &H40, &H60)
    Out "i", Pairs(&H69, &H130, &H49, &H130, &H130, &H69, &H69, &H131, &H131, &H49)
    Out "s k", Pairs(&H73, &H17F, &H6B, &H212A, &HE5, &H212B, &H3C9, &H2126)
    Out "greek", Pairs(&H3C3, &H3A3, &H3C3, &H3C2, &H3BC, &HB5, &H3B8, &H3F4, &H398, &H3D1)
    Out "latin", Pairs(&HE9, &HC9, &HFF, &H178, &HDF, &H1E9E, &H1C4, &H1C6, &H1C5, &H1C6, &H18E, &H258, &H18E, &H1DD)
    Out "newer", Pairs(&H13A0, &HAB70, &H10D0, &H1C90, &H1F8, &H1F9, &H23A, &H2C65, &H37B, &H3FD, &H400, &H450, &H1E9E, &HDF)
    Out "scripts", Pairs(&H414, &H434, &H10A0, &H2D00, &H1F80, &H1F88, &HFF21, &HFF41, &H24B6, &H24D0, &H2160, &H2170)
    Out "classes", Probe("[a-z]+", "AbC" & ChrW(&H130)), Probe("\w+", "x" & ChrW(&H130) & "y"), Probe("[^a-z]", "Q" & ChrW(&H131)), Probe("(" & ChrW(&H3A3) & ")\1", ChrW(&H3C3) & ChrW(&H3A3))
    Dim re As Object
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = "(h)(E)LLO"
    re.IgnoreCase = True
    re.Global = True
    Out re.Replace("Hello hELLO", "[$&|$2$1|$`]"), re.Execute("say HeLLo")(0).SubMatches(1)
End Sub
