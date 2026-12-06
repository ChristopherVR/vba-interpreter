' Scripting.Dictionary basics through late binding: Add, Count, Exists, Item as the default member, Keys and Items.
Option Explicit

Sub Main()
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    Out TypeName(d), d.Count, d.CompareMode
    d.Add "a", 1
    d.Add "b", "two"
    d.Add 3, 3.5
    d.Add Key:="named", Item:=True
    Out d.Count, d("a"), d.Item("b"), d(3), d("named")
    Out d.Exists("a"), d.Exists("A"), d.Exists(3), d.Exists("3"), d.Exists("zz")
    Dim k As Variant, it As Variant
    k = d.Keys
    it = d.Items
    Out TypeName(k), LBound(k), UBound(k), Fmt(k)
    Out TypeName(it), LBound(it), UBound(it), Fmt(it)
    Out TypeName(k(2)), TypeName(it(2)), TypeName(it(3))
    Out d.Keys()(1), d.Items()(1)
    d("a") = 10
    d.Item("b") = 20
    Out d("a"), d("b"), d.Count
    d("new") = "added"
    Out d.Count, d("new"), Fmt(d.Keys)
    Dim e As Object
    Set e = CreateObject("scripting.dictionary")
    k = e.Keys
    Out TypeName(k), LBound(k), UBound(k), e.Count, Fmt(e.Items)
End Sub
