' Empty matches under Global: where Execute and Replace step on after a match of length zero.
Option Explicit

Private Function List(ByVal pattern As String, ByVal subject As String) As String
    Dim re As Object, ms As Object, m As Object, s As String
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = pattern
    re.Global = True
    Set ms = re.Execute(subject)
    s = ms.Count & ":"
    For Each m In ms
        s = s & " [" & m.Value & "]" & m.FirstIndex
    Next
    List = s
End Function

Private Function Rep(ByVal pattern As String, ByVal subject As String, ByVal by As String) As String
    Dim re As Object
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = pattern
    re.Global = True
    Rep = re.Replace(subject, by)
End Function

Sub Main()
    Out List("a*", "baaac"), Rep("a*", "baaac", "-")
    Out List("", "abc"), Rep("", "abc", "-")
    Out List("x*", ""), Rep("x*", "", "-"), Rep("x*", "abc", "-")
    Out List("\b", "ab cd"), Rep("\b", "ab cd", "|")
    Out List("(?=b)", "abab"), Rep("(?=b)", "abab", "^")
    Out List("a|", "aba"), Rep("a|", "aba", "-")
    Out List("$", "ab"), Rep("$", "ab", "!")
    Out List("a??", "aa"), Rep("a*?", "aa", "-")
    Out List("", ChrW(&HD83D) & ChrW(&HDE00)), Len(Rep("", ChrW(&HD83D) & ChrW(&HDE00), "-"))
    Out List("\d*", "1a22b"), Rep("\d*", "1a22b", "<$&>")
    Dim re As Object
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = "^"
    re.Global = True
    re.MultiLine = True
    Out Replace(re.Replace("a" & vbLf & "b" & vbLf, ">"), vbLf, "/")
    re.Global = False
    re.Pattern = "x*"
    Out re.Replace("abc", "-"), re.Execute("abc").Count
End Sub
