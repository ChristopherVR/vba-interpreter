' Collections inside collections, collections of arrays, objects stored by reference and values by copy.
Option Explicit

Sub Main()
    Dim root As New Collection, row As Collection, r As Long, cl As Long
    For r = 1 To 3
        Set row = New Collection
        For cl = 1 To r
            row.Add r * 10 + cl
        Next
        root.Add row, "row" & r
    Next
    Out root.Count, root("row3").Count, root(3)(2), root("row2")(1)
    Dim s As String, item As Variant, inner As Variant
    For Each item In root
        For Each inner In item
            s = s & inner & ","
        Next
        s = s & "|"
    Next
    Out s
    root("row1").Add 99
    Out "nested object shared", root(1).Count, root(1)(2)
    Dim c As New Collection
    c.Add Array(1, 2, 3)
    Out c(1)(2), UBound(c(1))
    Dim v As Variant
    v = c(1)
    v(0) = 100
    Out "array item copied out", c(1)(0)
    Dim x As Long
    x = 5
    c.Add x
    x = 6
    Out "value stored by copy", c(2)
End Sub
