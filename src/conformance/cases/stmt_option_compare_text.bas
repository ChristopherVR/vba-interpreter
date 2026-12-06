' Option Compare Text makes =, <, Like, InStr and StrComp case-insensitive unless told otherwise.
Option Compare Text
Option Explicit

Sub Main()
    Out "abc" = "ABC", "a" < "B", "B" < "a"
    Out "HELLO" Like "h*o", "x" Like "[A-C]", "b" Like "[A-C]"
    Out InStr("Hello", "L"), InStr(1, "Hello", "L", vbBinaryCompare)
    Out StrComp("abc", "ABC"), StrComp("abc", "ABC", vbBinaryCompare)
    Out Replace("aAaA", "a", "x")
    Select Case "Apple"
        Case "apple": Out "case matched ignoring case"
        Case Else: Out "no"
    End Select
    Dim c As New Collection
    c.Add 1, "Key"
    Out c("KEY")
End Sub
