' With on a UDT variable, nested With, With on a Collection, and .member reads and writes.
Option Explicit

Private Type TPoint
    X As Long
    Y As Long
End Type

Private Type TBox
    Name As String
    TopLeft As TPoint
    Size As TPoint
End Type

Sub Main()
    Dim b As TBox
    With b
        .Name = "box"
        With .TopLeft
            .X = 1
            .Y = 2
        End With
        .Size.X = 10
        .Size.Y = .Size.X * 2
        Out .Name, .TopLeft.X, .TopLeft.Y, .Size.X, .Size.Y
    End With
    Dim c As New Collection
    With c
        .Add "a", "k1"
        .Add "b"
        Out .Count, .Item("k1"), .Item(2)
    End With
    Dim pts(1) As TPoint
    With pts(1)
        .X = 5
        .Y = .X + 1
    End With
    Out pts(1).X, pts(1).Y, pts(0).X
End Sub
