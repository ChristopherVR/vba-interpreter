' Escapes: hexadecimal, Unicode, octal, control letters, identity escapes, and when \N is a back reference (a group already opened) or an octal escape.
Option Explicit

' A string with control and non-ASCII characters shown as <code>.
Private Function Code(ByVal s As String) As String
    Dim i As Long, r As String, c As Long
    For i = 1 To Len(s)
        c = AscW(Mid$(s, i, 1)) And &HFFFF&
        If c < 32 Or c > 126 Then r = r & "<" & c & ">" Else r = r & Mid$(s, i, 1)
    Next
    Code = r
End Function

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
        Probe = "[" & Code(ms(0).Value) & "]@" & ms(0).FirstIndex
    End If
    Exit Function
F:
    Probe = "err " & Err.Number
End Function

Sub Main()
    Out "hex", Probe("\x41", "zA"), Probe("\x4g", "x4g"), Probe("\x", "x"), Probe("\x4", Chr(4))
    Out "unicode", Probe("\" & "u0041", "A"), Probe("\u004", "u004"), Probe("\u{41}", "A"), Probe("\u{41}", String(41, "u"))
    Out "octal", Probe("\101", "A"), Probe("\0", Chr(0)), Probe("\08", Chr(0) & "8"), Probe("\377", ChrW(255)), Probe("\400", " 0"), Probe("\18", Chr(1) & "8")
    Out "octal 2", Probe("\00", Chr(0)), Probe("\012", vbLf), Probe("\0123", vbLf & "3"), Probe("\9", "9"), Probe("\11", Chr(9)), Probe("\81", "81"), Probe("\1", Chr(1))
    Out "control", Probe("\cA", Chr(1)), Probe("\cj", vbLf), Probe("[\cA]", Chr(1)), Probe("\cZ", Chr(26))
    Out "simple", Probe("\t\n\r\f\v", vbTab & vbLf & vbCr & Chr(12) & Chr(11))
    Out "identity", Probe("\q", "q"), Probe("\/", "/"), Probe("\-", "-"), Probe("\a", "a"), Probe("\e", "e"), Probe("\z", "z"), Probe("\_", "_")
    Out "backref", Probe("(a)\1", "aa"), Probe("\1(a)", Chr(1) & "a"), Probe("(a)\2", "a" & Chr(2)), Probe("(a)\8", "a8"), Probe("(a)|\1b", "b")
    Out "open group", Probe("(a\1)", "a" & Chr(1)), Probe("(a)(b\2)", "ab"), Probe("(a)\1\2", "aa" & Chr(2)), Probe("(?:a)\1", "a" & Chr(1)), Probe("(?=(a))\1", "a")
    Out "backref ic", Probe("(a)\1", "aA", True), Probe("(a)\1", "aA")
    Out "two digits", Probe("(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)\10", "abcdefghijj"), Probe("(a)\10", "aa0"), Probe("(a)\11", "aa1"), Probe("(a)(b)\21", "abb1")
    Out "three digits", Probe("(a)\101", "aA"), Probe("(a)\100", "a@"), Probe("(a)\01", "a" & Chr(1)), Probe("(a)\400", "a 0"), Probe("(a)\12", "aa2")
    Out "twelve groups", Probe("(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)(l)\120", "abcdefghijklP"), Probe("(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)(l)\12", "abcdefghijkll"), Probe("(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)(l)\13", "abcdefghijkla3")
    Out "class octal", Probe("[\1]", Chr(1)), Probe("[\0]", Chr(0)), Probe("[\8]", "8"), Probe("[\18]", "8"), Probe("[\400]", "0"), Probe("[\1-\3]", Chr(2)), Probe("(a)[\1]", "a" & Chr(1))
    Out "class escapes", Probe("[\d-z]", "-"), Probe("[\s\S]", "x"), Probe("[\B]", "B"), Probe("[\b]", Chr(8))
End Sub
