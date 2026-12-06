' Objects and arrays as items: Set through Item, nested dictionaries, identity, and arrays stored as copies.
Option Explicit

Sub Main()
    Dim d As Object, c As Collection, inner As Object
    Set d = CreateObject("Scripting.Dictionary")
    Set c = New Collection
    d.Add "c", c
    d("c").Add 10
    d("c").Add 20
    Out d("c").Count, c.Count, d("c") Is c, TypeName(d("c"))
    Set inner = CreateObject("Scripting.Dictionary")
    inner.Add "x", 1
    Set d("inner") = inner
    d("inner")("y") = 2
    Out inner.Count, d("inner")("y"), d.Count
    Set d.Item("n") = Nothing
    Out d("n") Is Nothing, IsObject(d("n")), d.Count
    Dim v As Variant
    v = d.Items
    Out TypeName(v(0)), v(0) Is c, Fmt(v)
    d("c") = 5
    Out TypeName(d("c")), c.Count
    Dim arr As Variant
    arr = Array(1, 2, 3)
    d.Add "arr", arr
    arr(0) = 99
    Out d("arr")(0), UBound(d("arr")), TypeName(d("arr"))
    d("arr") = Array("a")
    Out Fmt(d("arr"))
    On Error Resume Next
    Set d("c") = 7
    Out "set scalar", Err.Number
    Err.Clear
    d("inner") = 1
    Out "let over object", Err.Number, TypeName(d("inner"))
End Sub
