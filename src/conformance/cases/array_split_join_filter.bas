' Split with limits and compare modes, Join with delimiters, Filter include/exclude and case.
Option Explicit

Sub Main()
    Dim p As Variant
    p = Split("a,b,,c", ",")
    Out UBound(p), Join(p, "|")
    p = Split("a,b,c,d", ",", 2)
    Out UBound(p), p(1)
    p = Split("one  two", " ")
    Out UBound(p), "[" & p(1) & "]"
    p = Split("")
    Out "empty string", UBound(p), LBound(p)
    p = Split("no delimiter here", ";")
    Out UBound(p), p(0)
    p = Split("aXbxc", "x")
    Out UBound(p)
    p = Split("aXbxc", "x", , vbTextCompare)
    Out UBound(p)
    p = Split("a b c")
    Out "default space", UBound(p)
    Out Join(Array(1, 2.5, True, "z")), Join(Array("a", "b"), ""), Join(Array(), "-") = ""
    Dim names As Variant
    names = Array("Anna", "bob", "Annette", "carl", "ANN")
    Out Filter(names, "Ann")
    Out Filter(names, "ann", True, vbTextCompare)
    Out Filter(names, "Ann", False)
    Out UBound(Filter(names, "zzz"))
    Dim words() As String
    words = Split("x y z")
    Out TypeName(words), TypeName(Split("q")), TypeName(Filter(words, "y"))
End Sub
