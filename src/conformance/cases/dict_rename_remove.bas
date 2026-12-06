' Key renames keep the position; Remove, RemoveAll and adding again; CompareMode after RemoveAll.
Option Explicit

Sub Main()
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.Add "a", 1
    d.Add "b", 2
    d.Add "c", 3
    d.Key("b") = "B2"
    Out Fmt(d.Keys), Fmt(d.Items), d("B2"), d.Exists("b")
    On Error Resume Next
    d.Key("a") = "a"
    Out "rename to itself", Err.Number, Fmt(d.Keys)
    Err.Clear
    On Error GoTo 0
    d.Remove "a"
    Out Fmt(d.Keys), d.Count
    d.Add "a", 4
    Out Fmt(d.Keys), Fmt(d.Items)
    d.RemoveAll
    Out d.Count, UBound(d.Keys)
    d.CompareMode = 1
    d.Add "X", 1
    Out d.Exists("x"), d.CompareMode
    d.Key("x") = 5
    Out TypeName(d.Keys()(0)), d(5), d.Exists("X")
    d.Key(5) = "y"
    Out Fmt(d.Keys)
    d.Remove "Y"
    Out d.Count
    d.RemoveAll
    d.RemoveAll
    Out d.Count
End Sub
