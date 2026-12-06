' UCase, LCase, Trim, LTrim, RTrim, Space and String, including Null and numeric arguments.
Option Explicit

Sub Main()
    Out UCase("MiXed 123"), LCase("MiXed 123"), UCase(True), LCase(1.5)
    Out "[" & Trim("  a b  ") & "]", "[" & LTrim("  a  ") & "]", "[" & RTrim("  a  ") & "]", "[" & Trim(vbTab & "x") & "]" = "[" & vbTab & "x]"
    Out "[" & Space(3) & "]", "[" & Space(0) & "]", String(4, "*"), String(3, "abc"), String(2, 65), String(0, "x") = ""
    Out Show(UCase(Null)), Show(Trim(Null)), Show(String(2, "q")), Show(Space(1))
    Dim pad As String
    pad = Right(Space(8) & "42", 8)
    Out "[" & pad & "]", "[" & Left("ab" & Space(6), 6) & "]"
    On Error Resume Next
    Out Space(-1)
    Out "negative Space", Err.Number
    Err.Clear
    Out String(2, "")
    Out "empty character", Err.Number
End Sub
