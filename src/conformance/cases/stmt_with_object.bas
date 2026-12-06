' With on class objects: the object is evaluated once, even if the variable is reassigned inside.
Option Explicit

Sub Main()
    Dim a As CPoint, b As CPoint
    Set a = New CPoint
    With a
        .X = 3
        .Y = 4
        Out .Describe()
        Set a = New CPoint
        .X = 30
        Out .Describe(), a.Describe()
    End With
    Set b = New CPoint
    With b
        .X = 1
        With .Clone()
            .X = 100
            Out "clone", .Describe()
        End With
        Out "original", .Describe()
    End With
End Sub
