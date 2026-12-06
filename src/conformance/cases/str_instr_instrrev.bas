' InStr and InStrRev with start positions, compare modes, empty strings and Null.
Option Explicit

Sub Main()
    Dim s As String
    s = "banana bandana"
    Out InStr(s, "an"), InStr(3, s, "an"), InStr(s, "xyz"), InStr(s, ""), InStr(5, s, "")
    Out InStr(1, s, "AN"), InStr(1, s, "AN", vbTextCompare), InStr(20, s, "a"), InStr("", "a"), InStr("", "")
    Out InStrRev(s, "an"), InStrRev(s, "an", 10), InStrRev(s, "AN", , vbTextCompare), InStrRev(s, "x")
    Out InStrRev(s, ""), InStrRev(s, "", 3), InStrRev("abc", "c", 2)
    Out Show(InStr(Null, "a")), Show(InStr("a", Null)), Show(InStr(1, "abc", "b"))
    On Error Resume Next
    Out InStr(0, s, "a")
    Out "InStr start 0", Err.Number
    Err.Clear
    Out InStrRev(s, "a", 0)
    Out "InStrRev start 0", Err.Number
    Err.Clear
    Out InStrRev(s, "a", 100)
    Out "InStrRev start past end", Err.Number
End Sub
