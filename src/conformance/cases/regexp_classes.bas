' Character classes and IgnoreCase: which characters \d, \w, \s, . and case-insensitive letters match, and \b around non-ASCII letters.
Option Explicit

' For each character of chars, 1 when the whole character matches the pattern, else 0.
Private Function Map(ByVal pattern As String, ByVal chars As String, Optional ByVal ic As Boolean = False) As String
    Dim re As Object, i As Long, s As String
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = "^(?:" & pattern & ")$"
    re.IgnoreCase = ic
    For i = 1 To Len(chars)
        If re.Test(Mid$(chars, i, 1)) Then s = s & "1" Else s = s & "0"
    Next
    Map = s
End Function

Private Function Cnt(ByVal pattern As String, ByVal subject As String) As Long
    Dim re As Object
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = pattern
    re.Global = True
    Cnt = re.Execute(subject).Count
End Function

Sub Main()
    Out "d", Map("\d", "05" & ChrW(&H663) & ChrW(&HFF11) & ChrW(178))
    Out "w", Map("\w", "aZ_9" & ChrW(233) & ChrW(&H3B1) & ChrW(&H5D0) & ChrW(&HFF41) & "-")
    Out "s ascii", Map("\s", " " & vbTab & vbLf & vbCr & Chr(11) & Chr(12))
    Out "s unicode", Map("\s", ChrW(160) & ChrW(&H2003) & ChrW(&H3000) & ChrW(&HFEFF) & ChrW(&H2028) & ChrW(&H2029) & ChrW(&H85) & ChrW(&H1680) & ChrW(&H180E) & ChrW(&H200B) & ChrW(&H202F))
    Out "S", Map("\S", " a" & ChrW(160))
    Out "D W", Map("\D", "1a"), Map("\W", "a" & ChrW(233) & "-")
    Out "dot", Map(".", vbLf & vbCr & ChrW(&H2028) & ChrW(&H2029) & Chr(0) & "a")
    Out "ic ascii", Map("a", "aA", True), Map("[a-z]", "mM", True), Map("[^a]", "A", True), Map("[A-Z]", "m", True)
    Out "ic latin", Map(ChrW(233), ChrW(233) & ChrW(201), True), Map("[" & ChrW(224) & "-" & ChrW(229) & "]", ChrW(194), True)
    Out "ic special", Map("s", ChrW(&H17F) & "S", True), Map("k", ChrW(&H212A), True), Map(ChrW(&H3C3), ChrW(&H3A3) & ChrW(&H3C2), True), Map("i", ChrW(&H130) & ChrW(&H131), True)
    Out "ic sharp", Map(ChrW(223), ChrW(&H1E9E), True), Map("ss", ChrW(223), True), Map(ChrW(255), ChrW(&H178), True)
    Out "ic cyrillic", Map(ChrW(&H434), ChrW(&H414), True)
    Out "ic escape", Map("\x41", "a", True), Map("\" & "u00e9", ChrW(201), True)
    Out "ic class special", Map("[a-z]", ChrW(&H17F) & ChrW(&H212A), True), Map("\w", ChrW(&H17F) & ChrW(&H212A), True)
    Out "ic range edge", Map("[Z-a]", "z_A", True), Map("[^A-Z]", "a", True)
    Out "b", Cnt("\b", "caf" & ChrW(233) & " ok"), Cnt("\B", "ab")
    Out "class ranges", Map("[a-cx-z]", "abdxz"), Map("[\d.]", "5.x"), Map("[\w-]", "a-!"), Map("[-a]", "-ab"), Map("[a-]", "-ab")
    Out "class escapes", Map("[\b]", Chr(8) & "b"), Map("[\]]", "]"), Map("[\\]", "\"), Map("[^\d\s]", "1 a"), Map("[\n]", vbLf & "n")
    Out "class dot", Map("[.]", ".a"), Map("[$^]", "$^"), Map("[a^]", "^"), Map("[\^a]", "^")
End Sub
