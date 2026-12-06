' StrComp results and Null, StrConv upper/lower/proper case, and StrReverse.
Option Explicit

Sub Main()
    Out StrComp("a", "b"), StrComp("b", "a"), StrComp("a", "a"), StrComp("a", "A"), StrComp("a", "A", vbTextCompare)
    Out StrComp("abc", "abcd"), StrComp("", "a"), StrComp("10", "9"), StrComp(10, 9), Show(StrComp(Null, "a"))
    Out StrComp("Zebra", "apple", vbBinaryCompare), StrComp("Zebra", "apple", vbTextCompare)
    Out StrConv("hello wORLD", vbProperCase), StrConv("abc", vbUpperCase), StrConv("ABC", vbLowerCase)
    Out StrConv("o'neil mc-donald  two", vbProperCase), StrConv("123abc def", vbProperCase)
    Out StrReverse("abc"), "[" & StrReverse("") & "]", StrReverse("racecar"), StrReverse(12.5)
End Sub
