' Explicit Let, implicit assignment and Set with objects, including Set to Nothing and missing Set.
Option Explicit

Sub Main()
    Dim x As Long, s As String
    Let x = 5
    Let s = "abc" & x
    Out x, s
    Dim c As Collection, c2 As Collection
    Set c = New Collection
    c.Add 1
    Set c2 = c
    c2.Add 2
    Out c.Count, c Is c2
    Set c2 = Nothing
    Out c2 Is Nothing, c.Count
    Dim v As Variant
    Set v = c
    Out IsObject(v), TypeName(v)
    v = 3
    Out IsObject(v), Show(v)
    On Error Resume Next
    Dim o As Object
    o = 5
    Out "assign to a Nothing object without Set", Err.Number
End Sub
