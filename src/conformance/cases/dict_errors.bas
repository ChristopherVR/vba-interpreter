' Scripting.Dictionary errors: duplicate and missing keys, renaming, CompareMode on a filled dictionary, arrays as keys, arguments.
Option Explicit

Sub Main()
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.Add "a", 1
    d.Add "b", 2
    On Error Resume Next
    d.Add "a", 3
    Out "duplicate", Err.Number, Err.Description, d("a")
    Err.Clear
    d.Remove "zz"
    Out "remove missing", Err.Number, Err.Description, d.Count
    Err.Clear
    d.Key("zz") = "y"
    Out "rename missing", Err.Number, Err.Description, d.Count
    Err.Clear
    d.Key("a") = "b"
    Out "rename to existing", Err.Number, Err.Description, Fmt(d.Keys)
    Err.Clear
    d.CompareMode = 1
    Out "compare mode filled", Err.Number, Err.Description, d.CompareMode
    Err.Clear
    d.Add Array(1, 2), 1
    Out "array key", Err.Number, Err.Description, d.Count
    Err.Clear
    Dim a(1) As Long
    Out d.Exists(a)
    Out "array exists", Err.Number, Err.Description
    Err.Clear
    Out d(a)
    Out "array item", Err.Number, Err.Description, d.Count
    Err.Clear
    d.Remove a
    Out "array remove", Err.Number, Err.Description, d.Count
    Err.Clear
    d.Add "c"
    Out "add one arg", Err.Number, Err.Description, d.Count
    Err.Clear
    Out d.Nope
    Out "unknown member", Err.Number, Err.Description
    Err.Clear
    d.Count = 5
    Out "set count", Err.Number, Err.Description
    Err.Clear
    Dim k As Variant
    k = d.Keys(0)
    Out "keys with index", Err.Number, Err.Description, Fmt(k)
    Err.Clear
    d.Remove
    Out "remove no arg", Err.Number, Err.Description
    Err.Clear
    Out d.Exists()
    Out "exists no arg", Err.Number, Err.Description
    Err.Clear
    Dim e As Object
    Set e = CreateObject("Scripting.Dictionary")
    e.CompareMode = 5
    Out "compare mode 5", Err.Number, e.CompareMode
    Err.Clear
    e.CompareMode = -1
    Out "compare mode -1", Err.Number, Err.Description, e.CompareMode
    Err.Clear
    e.CompareMode = 2
    Out "compare mode 2", Err.Number, e.CompareMode
    Err.Clear
    e.CompareMode = "x"
    Out "compare mode text", Err.Number, Err.Description, e.CompareMode
    Err.Clear
    e.CompareMode = 1.6
    Out "compare mode fraction", Err.Number, e.CompareMode
    Err.Clear
    e.Add "k", 1
    e.CompareMode = e.CompareMode
    Out "compare mode same", Err.Number, Err.Description
    Err.Clear
    e.RemoveAll
    e.CompareMode = 0
    Out "compare mode after RemoveAll", Err.Number, e.CompareMode
End Sub
