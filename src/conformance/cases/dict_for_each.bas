' For Each over a Dictionary visits its keys in insertion order; Keys and Items keep that order; changes during the loop.
Option Explicit

Sub Main()
    Dim d As Object, k As Variant, s As String
    Set d = CreateObject("Scripting.Dictionary")
    d.Add "z", 1
    d.Add "a", 2
    d.Add 5, 3
    d.Add "m", 4
    For Each k In d
        s = s & k & "=" & d(k) & " "
    Next
    Out s
    d.Remove "a"
    d.Add "a", 9
    s = ""
    For Each k In d
        s = s & k & " "
    Next
    Out s
    s = ""
    Dim it As Variant
    For Each it In d.Items
        s = s & it & " "
    Next
    Out s
    Dim i As Long, ks As Variant
    ks = d.Keys
    For i = 0 To d.Count - 1
        Out i, ks(i), d.Items()(i)
    Next
    s = ""
    For Each k In d
        If CStr(k) = "z" Then d.Remove "m"
        s = s & k & " "
    Next
    Out "remove during", s, d.Count
    s = ""
    For Each k In d
        If CStr(k) = "5" Then d.Add "late", 0
        s = s & k & " "
    Next
    Out "add during", s, d.Count
    Dim e As Object
    Set e = CreateObject("Scripting.Dictionary")
    For Each k In e
        Out "never"
    Next
    Out "empty done"
End Sub
