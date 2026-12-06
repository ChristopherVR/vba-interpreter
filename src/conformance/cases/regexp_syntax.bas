' Syntax VBScript's engine rejects (and the error it raises) or reads literally: lookbehind, named groups, inline flags, bad quantifiers and brackets.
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
    Out "lookbehind", Probe("(?<=a)b", "ab"), Probe("(?<!a)b", "cb")
    Out "named", Probe("(?<n>a)", "a"), Probe("(?P<n>a)", "a"), Probe("(a)\k<n>", "ak<n>")
    Out "flags", Probe("(?i)a", "A"), Probe("(?#c)a", "a"), Probe("(?>a)", "a")
    Out "property", Probe("\p{L}", "p{L}"), Probe("\P{L}", "P{L}")
    Out "posix", Probe("[[:alpha:]]", "a"), Probe("\Q.\E", "Q.E")
    Out "anchors", Probe("\Aa", "Aa"), Probe("a\Z", "aZ"), Probe("\Ga", "Ga")
    Out "quantifier", Probe("a**", "aa"), Probe("*a", "a"), Probe("+", "+"), Probe("?", "?"), Probe("a++", "aa"), Probe("a?+", "a"), Probe("a|*", "a")
    Out "quantified assertion", Probe("(?=a)*", "a"), Probe("(?=a)+a", "a"), Probe("^*", "a"), Probe("$+", "a"), Probe("\b+", "a"), Probe("(?!a)?b", "b")
    Out "braces", Probe("a{", "a{"), Probe("a{1", "a{1"), Probe("a{x}", "a{x}"), Probe("{", "{"), Probe("}", "}"), Probe("a{,2}", "a{,2}"), Probe("{1}", "{1}")
    Out "counts", Probe("a{2,1}", "aa"), Probe("a{1,2}{3}", "aaa"), Probe("a{1}?", "a"), Probe("x{99999999999}", "x"), Probe("a{0,0}", "a"), Probe("a{65536}", "a")
    Out "brackets", Probe("[a", "a"), Probe("[]a]", "]a"), Probe("[^]a]", "ba"), Probe("[]", "a"), Probe("[^]", "a"), Probe("]", "]")
    Out "ranges", Probe("[z-a]", "a"), Probe("[a-\d]", "-"), Probe("[\w-z]", "-"), Probe("[a-a]", "a")
    Out "parens", Probe("(a", "a"), Probe("a)", "a)"), Probe("(?:a", "a"), Probe("()", "a"), Probe("(|a)", "a"), Probe("(?", "a"), Probe("(?x)", "a"), Probe("(*)", "a")
    Out "trailing", Probe("a\", "a\"), Probe("\", "\"), Probe("[\", "\")
    Dim re As Object
    Set re = CreateObject("VBScript.RegExp")
    On Error Resume Next
    re.Pattern = "("
    Out "set bad pattern", Err.Number, re.Pattern
    Err.Clear
    Out re.Test("a")
    Out "test bad", Err.Number, Err.Description
    Err.Clear
    Out re.Execute("a").Count
    Out "execute bad", Err.Number, Err.Description
    Err.Clear
    Out re.Replace("a", "b")
    Out "replace bad", Err.Number, Err.Description
End Sub
