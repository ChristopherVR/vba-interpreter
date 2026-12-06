' The default Option Compare Binary: case and code-point ordering matter.
Option Explicit

Sub Main()
    Out "abc" = "ABC", "a" < "B", "B" < "a", "Z" < "a"
    Out "HELLO" Like "h*o", "x" Like "[A-C]", "B" Like "[A-C]"
    Out InStr("Hello", "L"), InStr(1, "Hello", "L", vbTextCompare)
    Out StrComp("abc", "ABC"), StrComp("abc", "ABC", vbTextCompare), StrComp("a", "a")
    Out Replace("aAaA", "a", "x"), Replace("aAaA", "a", "x", , , vbTextCompare)
    Out "" < "a", "abc" < "abd", "ab" < "abc"
End Sub
