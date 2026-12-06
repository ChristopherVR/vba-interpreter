' Quantifiers (greedy and lazy, counted), repeated groups, alternation and lookahead.
Option Explicit

' The first match of a pattern as [value]@index, "none", or the error the pattern raises.
Private Function Probe(ByVal pattern As String, ByVal subject As String, Optional ByVal ic As Boolean = False) As String
    Dim re As Object, ms As Object
    Set re = CreateObject("VBScript.RegExp")
    On Error GoTo F
    re.Pattern = pattern
    re.IgnoreCase = ic
    Set ms = re.Execute(subject)
    If ms.Count = 0 Then
        Probe = "none"
    Else
        Probe = "[" & ms(0).Value & "]@" & ms(0).FirstIndex
    End If
    Exit Function
F:
    Probe = "err " & Err.Number & " " & Err.Description
End Function

Sub Main()
    Out Probe("a+?", "aaa"), Probe("a*?b", "aab"), Probe("a{2}", "aaa"), Probe("a{2,}", "aaaa"), Probe("a{1,2}", "aaa"), Probe("a{0}", "a"), Probe("a{2,3}?", "aaaa")
    Out Probe("ab|cd", "xcd"), Probe("a(b|c)d", "acd"), Probe("^ab|cd$", "xcd"), Probe("a|ab", "ab")
    Out Probe("<.+>", "<a><b>"), Probe("<.+?>", "<a><b>"), Probe("(a|ab)(c|bcd)(d*)", "abcd")
    Out Probe("(ab)+", "xababx"), Probe("(?:a|b)+", "cabba"), Probe("(a+)+b", "aaab"), Probe("(\w)\1*", "xxxy"), Probe("(?:a{2})+", "aaaaa")
    Out Probe("x(?=y)", "xzxy"), Probe("x(?!y)", "xyxz"), Probe("(?=(a+))a*b\1", "baaabac")
    Out Probe("\d{3}-\d{4}", "call 555-1234 now"), Probe("[A-Z][a-z]+", "hello World"), Probe("colou?r", "color colour")
    Out Probe("(\w+)\s\1", "this is is it"), Probe("\bis\b", "this is"), Probe("[^aeiou\s]+", "aei xyz")
    Out Probe("a.c", "abc", True), Probe("A.C", "abc", True), Probe("^$", ""), Probe("a{1,3}?a", "aaaa")
End Sub
