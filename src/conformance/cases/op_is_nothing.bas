' Is compares object identity; Nothing, Variants holding objects and two Collections.
Option Explicit

Sub Main()
    Dim a As Collection, b As Collection, c As Collection
    Out a Is Nothing, a Is b
    Set a = New Collection
    Set b = a
    Set c = New Collection
    Out a Is b, a Is c, a Is Nothing, Not a Is Nothing
    Dim v As Variant, o As Object
    Set v = a
    Set o = a
    Out v Is a, o Is b, o Is c
    Set b = Nothing
    Out a Is Nothing, b Is Nothing
    Set v = Nothing
    Out IsObject(v), v Is Nothing, TypeName(v)
    On Error Resume Next
    Dim w As Variant, r As Boolean
    w = 5
    r = w Is Nothing
    Out "Is on a non-object Variant", Err.Number
End Sub
