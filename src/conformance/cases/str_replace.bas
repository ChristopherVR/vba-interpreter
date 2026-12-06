' Replace with start, count and compare: a start past 1 drops the leading characters from the result.
Option Explicit

Sub Main()
    Dim s As String
    s = "one two one two one"
    Out Replace(s, "one", "1")
    Out Replace(s, "one", "1", , 2)
    Out Replace(s, "one", "1", 5)
    Out Replace(s, "one", "1", 5, 1)
    Out Replace(s, "ONE", "1"), Replace(s, "ONE", "1", , , vbTextCompare)
    Out "[" & Replace(s, " ", "") & "]", Replace("aaa", "a", "aa"), Replace("aaaa", "aa", "b")
    Out "[" & Replace("abc", "", "x") & "]", "[" & Replace("", "a", "b") & "]", Replace("abc", "b", "", , 0)
    Out "[" & Replace("abc", "a", "x", 10) & "]"
    Out Show(Replace(Null, "a", "b"))
End Sub
