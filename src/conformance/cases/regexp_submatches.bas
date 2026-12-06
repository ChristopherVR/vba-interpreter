' SubMatches: the groups of a match, Empty for a group that did not take part, nested and repeated groups (the last repetition), and the range errors.
Option Explicit

' A match and its groups: value|group1|group2..., with Fmt for Empty.
Private Function Subs(ByVal pattern As String, ByVal subject As String) As String
    Dim re As Object, m As Object, i As Long, s As String
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = pattern
    Set m = re.Execute(subject)(0)
    s = m.Value
    For i = 0 To m.SubMatches.Count - 1
        s = s & "|" & Fmt(m.SubMatches(i))
    Next
    Subs = s
End Function

Sub Main()
    Dim re As Object, m As Object, sm As Object, v As Variant, s As String
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = "(\w+)@(\w+)\.(com|org)"
    Set m = re.Execute("mail joe@site.org now")(0)
    Set sm = m.SubMatches
    Out TypeName(sm), sm.Count, sm(0), sm.Item(1), sm(2)
    For Each v In sm
        s = s & v & "|"
    Next
    Out s
    re.Pattern = "(a)|(b)"
    re.Global = True
    Dim ms As Object
    Set ms = re.Execute("ab")
    Out ms(0).SubMatches.Count, Fmt(ms(0).SubMatches(0)), Fmt(ms(0).SubMatches(1)), TypeName(ms(0).SubMatches(1))
    Out Fmt(ms(1).SubMatches(0)), Fmt(ms(1).SubMatches(1))
    Out Subs("(x)?y", "y"), Subs("(a*)b", "b"), Subs("abc", "abc")
    Out Subs("((a)(b(c)))(?:d)(e)", "abcde")
    Out Subs("(a)+", "aaa"), Subs("(a|b)+", "ab"), Subs("(?:(a)b)+", "abab"), Subs("(?:(\d)(\w))+", "1a2b")
    Out Subs("(z)((a+)?(b+)?(c))", "zaacbbbcac"), Subs("((a)|b)", "b")
    Out Subs("(a*)", "b"), Subs("(a*){2}", "aab"), Subs("(.*?)a(?!(a+)b\2c)\2(.*)", "baaabaac")
    Out Subs("(?=(a+))a*b\1", "baaabac"), Subs("(?!(a))b", "b")
    On Error Resume Next
    Set m = re.Execute("ab")(0)
    Out m.SubMatches(9)
    Out "submatch range", Err.Number, Err.Description
    Err.Clear
    Out m.SubMatches(-1)
    Out "submatch negative", Err.Number
    Err.Clear
    Out ms(5).Value
    Out "match range", Err.Number, Err.Description
    Err.Clear
    Out ms(-1).Value
    Out "match negative", Err.Number
    Err.Clear
    m.Value = "x"
    Out "let value", Err.Number, Err.Description
    Err.Clear
    Out m.SubMatches.Count
    m.SubMatches.Count = 2
    Out "let count", Err.Number
End Sub
