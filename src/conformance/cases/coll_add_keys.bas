' Collection.Add with keys and Before/After positions (by index and by key), and Item by index and key.
Option Explicit

Function Dump(ByVal c As Collection) As String
    Dim x As Variant
    For Each x In c
        Dump = Dump & x & " "
    Next
    Dump = Trim(Dump)
End Function

Sub Main()
    Dim c As New Collection
    c.Add "apple", "a"
    c.Add "cherry", "c"
    c.Add "banana", "b", "c"
    c.Add "first", , 1
    c.Add "last", , , c.Count
    c.Add "after apple", , , "a"
    Out Dump(c)
    Out c.Count, c(1), c("b"), c.Item("A"), c.Item(c.Count)
    Out c!c, c![b]
    Dim k As Variant
    k = "c"
    Out c(k)
    c.Add 42, "num"
    Out Show(c("num"))
    c.Add "ten", "10"
    Out c("10"), c(2)
End Sub
