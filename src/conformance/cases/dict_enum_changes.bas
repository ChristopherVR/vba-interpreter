' For Each over a Dictionary while the loop changes it: the loop is live, reads the next entry before the body runs, and skips removed entries.
Option Explicit

Private Function Fill() As Object
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.Add "a", 1
    d.Add "b", 2
    d.Add "c", 3
    d.Add "d", 4
    Set Fill = d
End Function

Sub Main()
    Dim d As Object, k As Variant, s As String
    Set d = Fill()
    For Each k In d
        If k = "b" Then d.Remove "b"
        s = s & k & " "
    Next
    Out "remove current", s
    Set d = Fill(): s = ""
    For Each k In d
        If k = "a" Then d.Remove "d"
        s = s & k & " "
    Next
    Out "remove last", s
    Set d = Fill(): s = ""
    For Each k In d
        If k = "a" Then d.RemoveAll
        s = s & k & " "
    Next
    Out "remove all", s
    Set d = Fill(): s = ""
    For Each k In d
        If k = "a" Then d.Key("c") = "x"
        s = s & k & " "
    Next
    Out "rename", s
    Set d = Fill(): s = ""
    For Each k In d
        If k = "d" Then d.Add "e", 5
        s = s & k & " "
    Next
    Out "add at last", s
    Set d = Fill(): s = ""
    For Each k In d
        If k = "a" Then d.Add "e", 5: d.Add "f", 6
        s = s & k & " "
    Next
    Out "add two", s
    Set d = Fill(): s = ""
    For Each k In d
        If k = "a" Then d.Remove "b": d.Remove "c"
        s = s & k & " "
    Next
    Out "remove two", s
    Set d = Fill(): s = ""
    For Each k In d
        If k = "a" Then d.Remove "b": d.Add "b", 9
        s = s & k & " "
    Next
    Out "remove readd", s
    Set d = Fill(): s = ""
    For Each k In d
        If k = "a" Then s = s & Fmt(d("zz")) & " "
        s = s & k & " "
    Next
    Out "read missing", s
    Set d = Fill(): s = ""
    Dim it As Variant
    For Each it In d.Items
        If it = 1 Then d.Remove "b"
        s = s & it & " "
    Next
    Out "items snapshot", s
End Sub
