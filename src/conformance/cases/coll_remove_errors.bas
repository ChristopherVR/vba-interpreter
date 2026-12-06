' Collection.Remove by index and key, and the errors for duplicate keys, bad indexes and missing keys.
Option Explicit

Sub Main()
    Dim c As New Collection, i As Long
    For i = 1 To 5
        c.Add i * 10, "k" & i
    Next
    c.Remove 1
    c.Remove "k3"
    Out c.Count, c(1), c(2), c(3)
    On Error Resume Next
    c.Add 99, "K2"
    Out "duplicate key", Err.Number, Err.Description
    Err.Clear
    Out c(0)
    Out "index 0", Err.Number, Err.Description
    Err.Clear
    Out c(10)
    Out "index 10", Err.Number
    Err.Clear
    Out c("missing")
    Out "missing key", Err.Number, Err.Description
    Err.Clear
    c.Remove "nope"
    Out "remove missing", Err.Number
    Err.Clear
    c.Remove 7
    Out "remove bad index", Err.Number
    Err.Clear
    c.Add 1, 5
    Out "numeric key", Err.Number
    Err.Clear
    c(1) = 5
    Out "assign item", Err.Number
    Err.Clear
    Dim e As New Collection
    Out e(1)
    Out "empty", Err.Number, e.Count
    Err.Clear
    c.Add 7, ""
    Out "empty key", Err.Number, c.Count
End Sub
