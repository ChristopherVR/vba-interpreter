' Objects as keys are compared by identity, even when they have a default member; Nothing as a key.
Option Explicit

Sub Main()
    Dim d As Object, c1 As Collection, c2 As Collection, c3 As Collection, k As Variant
    Set d = CreateObject("Scripting.Dictionary")
    Set c1 = New Collection
    Set c2 = New Collection
    d.Add c1, "first"
    Out d.Exists(c1), d.Exists(c2), d(c1), d.Count
    Set c3 = c1
    Out d.Exists(c3)
    d.Add c2, "second"
    Out d.Count, d(c2)
    For Each k In d.Keys
        Out TypeName(k), k Is c1
    Next
    Dim a As New CKey, b As New CKey
    a.Name = "x"
    b.Name = "x"
    d.Add a, "a"
    Out d.Exists(b), d.Exists("x"), d.Exists(a)
    d.Add "x", "string x"
    Out d.Count, d("x"), d(a)
    On Error Resume Next
    d.Add Nothing, "nothing"
    Out "nothing key", Err.Number, Err.Description, d.Count
    Err.Clear
    Out "exists nothing", d.Exists(Nothing), Err.Number
    Err.Clear
    Dim t As Object
    Set t = CreateObject("Scripting.Dictionary")
    t.CompareMode = 1
    t.Add a, 1
    Out "text object", Err.Number, t.Exists(a), t.Exists(b), t.Exists("X")
    Err.Clear
    Out "self", d.Exists(d)
    d.Add d, "self"
    Out "self key", Err.Number, d.Exists(d), d.Count
End Sub
