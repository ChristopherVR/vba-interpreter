' CompareMode: binary keys keep case apart, text keys fold it; which characters text mode treats as the same key.
Option Explicit

Private Function Same(ByVal mode As Long, ByVal a As String, ByVal b As String) As String
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    On Error GoTo F
    d.CompareMode = mode
    d.Add a, 1
    Same = CStr(d.Exists(b))
    Exit Function
F:
    Same = "err " & Err.Number
End Function

Sub Main()
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.CompareMode = vbTextCompare
    d.Add "Apple", 1
    Out d.Exists("APPLE"), d("apple"), Fmt(d.Keys), d.CompareMode
    On Error Resume Next
    d.Add "aPPLE", 2
    Out "dup", Err.Number
    Err.Clear
    On Error GoTo 0
    d("APPLE") = 5
    Out d("Apple"), Fmt(d.Keys)
    d.Key("APPLE") = "Banana"
    Out Fmt(d.Keys), d.Exists("banana")
    d.Remove "BANANA"
    Out d.Count
    Out "binary", Same(0, "a", "A"), Same(0, "a", "a")
    Out "text case", Same(1, "a", "A"), Same(1, "abc", "ABC"), Same(1, "abc", "abd")
    Out "text sharp s", Same(1, ChrW(223), "ss"), Same(1, "stra" & ChrW(223) & "e", "STRASSE"), Same(1, ChrW(223), ChrW(&H1E9E))
    Out "text accent", Same(1, ChrW(233), "e"), Same(1, ChrW(233), ChrW(201)), Same(1, "e" & ChrW(&H301), ChrW(233))
    Out "text width", Same(1, ChrW(&HFF21), "A"), Same(1, ChrW(&HFF41), "a")
    Out "text hyphen", Same(1, "co-op", "coop"), Same(1, "it's", "its")
    Out "text kana", Same(1, ChrW(&H30A2), ChrW(&H3042))
    Out "text ligature", Same(1, ChrW(&HFB01), "fi"), Same(1, ChrW(230), "ae"), Same(1, ChrW(230), ChrW(198))
    Out "text greek", Same(1, ChrW(&H3A3), ChrW(&H3C3)), Same(1, ChrW(&H3C2), ChrW(&H3C3))
    Out "text dotless", Same(1, "I", ChrW(&H131)), Same(1, "i", ChrW(&H130))
    Out "text cyrillic", Same(1, ChrW(&H414), ChrW(&H434))
    Out "text nul", Same(1, "a" & Chr(0) & "b", "ab")
    Out "text superscript", Same(1, ChrW(178), "2")
    Out "database", Same(2, "a", "A"), Same(2, "a", "a")
    Out "lcid 1033", Same(1033, "a", "A")
    Out "mode 3", Same(3, "a", "A")
End Sub
