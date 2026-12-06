' For Each over a Collection of values and objects, nested, and Exit For.
Option Explicit

Sub Main()
    Dim c As New Collection, x As Variant, s As String
    c.Add "a": c.Add 2: c.Add 3.5
    For Each x In c
        s = s & Show(x) & " "
    Next
    Out s
    Dim outer As New Collection, inner As Collection
    Set inner = New Collection
    inner.Add 1: inner.Add 2
    outer.Add inner
    Set inner = New Collection
    inner.Add 3
    outer.Add inner
    Dim o As Variant
    s = ""
    For Each o In outer
        For Each x In o
            s = s & x
        Next
        s = s & "|"
    Next
    Out s
    Dim empty1 As New Collection
    s = "none"
    For Each x In empty1
        s = "some"
    Next
    Out s
    For Each x In c
        If VarType(x) = vbInteger Then Exit For
    Next
    Out "stopped at", x
End Sub
