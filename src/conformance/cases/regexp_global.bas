' Global: Execute returns every match, For Each over the MatchCollection, Item and its default; matches do not overlap.
Option Explicit

Sub Main()
    Dim re As Object, ms As Object, m As Object, s As String, i As Long
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = "\d+"
    re.Global = True
    Set ms = re.Execute("a1 b22 c333 d")
    Out ms.Count
    For Each m In ms
        s = s & m.Value & "@" & m.FirstIndex & "/" & m.Length & " "
    Next
    Out s
    For i = 0 To ms.Count - 1
        Out i, ms(i), ms.Item(i).FirstIndex
    Next
    re.Global = False
    Out re.Execute("a1 b22").Count
    re.Global = True
    re.Pattern = "o"
    Out re.Execute("foo boo").Count, re.Replace("foo boo", "0")
    re.Global = False
    Out re.Replace("foo boo", "0")
    re.Global = True
    re.Pattern = "aa"
    Set ms = re.Execute("aaaaa")
    Out ms.Count, ms(0).FirstIndex, ms(1).FirstIndex
    re.Pattern = "x"
    Out ms.Count, ms(0)
    re.Pattern = "\w+"
    s = ""
    For Each m In re.Execute("one two  three")
        s = s & m & ","
    Next
    Out s
End Sub
