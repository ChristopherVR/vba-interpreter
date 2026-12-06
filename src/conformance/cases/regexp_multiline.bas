' ^ and $ with and without MultiLine, which characters end a line, and what . matches.
Option Explicit

Private Function Hits(ByVal pattern As String, ByVal subject As String, ByVal multi As Boolean) As String
    Dim re As Object, ms As Object, m As Object, s As String
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = pattern
    re.Global = True
    re.MultiLine = multi
    Set ms = re.Execute(subject)
    s = ms.Count & ":"
    For Each m In ms
        s = s & " " & m.FirstIndex & "/" & m.Length
    Next
    Hits = s
End Function

Sub Main()
    Dim crlf As String
    crlf = "a" & vbCrLf & "b" & vbCrLf
    Out "^ single", Hits("^\w", "a" & vbLf & "b", False)
    Out "^ multi lf", Hits("^\w", "a" & vbLf & "b", True)
    Out "^ multi cr", Hits("^\w", "a" & vbCr & "b", True)
    Out "^ multi crlf", Hits("^\w", crlf, True)
    Out "$ single", Hits("\w$", "a" & vbLf & "b", False)
    Out "$ single trailing lf", Hits("\w$", "a" & vbLf, False)
    Out "$ multi lf", Hits("\w$", "a" & vbLf & "b", True)
    Out "$ multi cr", Hits("\w$", "a" & vbCr & "b", True)
    Out "$ multi crlf", Hits("\w$", crlf, True)
    Out "empty $ multi crlf", Hits("$", crlf, True)
    Out "empty ^ multi crlf", Hits("^", crlf, True)
    Out "dot lf", Hits("a.b", "a" & vbLf & "b", False)
    Out "dot cr", Hits("a.b", "a" & vbCr & "b", False)
    Out "dot u2028", Hits("a.b", "a" & ChrW(&H2028) & "b", False)
    Out "dot u2029", Hits("a.b", "a" & ChrW(&H2029) & "b", False)
    Out "^ multi u2028", Hits("^b", "a" & ChrW(&H2028) & "b", True)
    Out "$ multi u2029", Hits("a$", "a" & ChrW(&H2029) & "b", True)
    Out "dot nul", Hits("a.b", "a" & Chr(0) & "b", False)
    Out "class neg lf", Hits("a[^x]b", "a" & vbLf & "b", False)
    Out "s lf", Hits("a\sb", "a" & vbLf & "b", False)
    Out "^$ multi empty lines", Hits("^$", vbLf & vbLf, True)
    Out "anchors both", Hits("^a$", "a" & vbLf & "a", True), Hits("^a$", "a" & vbLf & "a", False)
End Sub
