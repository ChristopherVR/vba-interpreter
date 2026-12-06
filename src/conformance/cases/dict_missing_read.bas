' Reading a missing key through Item adds it with the value Empty; Exists never adds.
Option Explicit

Sub Main()
    Dim d As Object, v As Variant
    Set d = CreateObject("Scripting.Dictionary")
    v = d("x")
    Out IsEmpty(v), d.Count, d.Exists("x"), TypeName(d("x"))
    If d("y") = "" Then Out "compared", d.Count
    Out d.Exists("z"), d.Count
    Out Fmt(d.Item("w")), d.Count, Fmt(d.Keys)
    Dim o As Object
    On Error Resume Next
    Set o = d("obj")
    Out "set from missing", Err.Number, Err.Description, d.Count, d.Exists("obj")
    Err.Clear
    On Error GoTo 0
    Out IsEmpty(d.Items()(0))
    d("x") = d("x") + 1
    d("x") = d("x") + 1
    Out d("x"), TypeName(d("x")), d.Count
    Out TypeName(d.Item(5)), d.Count, TypeName(d.Keys()(d.Count - 1))
End Sub
