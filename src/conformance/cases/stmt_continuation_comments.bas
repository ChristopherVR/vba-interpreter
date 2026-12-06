' Line continuations, Rem and apostrophe comments, colon-separated statements and type-declaration suffixes.
Option Explicit

Sub Main()
    Dim total As Long, s As String ' trailing comment
    Rem a Rem comment line
    total = 1 + _
            2 + _
            3
    s = "con" & _
        "cat" ' comment after continuation
    Out total, s
    Dim a&, b%, c#, d$, e!, f@
    a = 70000: b = 2: c = 1.5: d = "str": e = 0.25: f = 1.5
    Out TypeName(a), TypeName(b), TypeName(c), TypeName(d), TypeName(e), TypeName(f)
    Dim x As Long: x = 5: x = x * 2: Out "colons", x
    Out Mid$("abcdef", _
        2, _
        3)
    Dim msg As String
    msg = "it's not a comment ' inside a string"
    Out msg
    total = 0: Rem Rem after a colon
    Out total
End Sub
