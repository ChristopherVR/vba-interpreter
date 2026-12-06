' Class properties with arguments (indexed Get/Let), an optional argument, and a Property Set with an index.
Option Explicit

Sub Main()
    Dim g As New CGrid
    g.Init 3, 4
    g.Cell(1, 1) = 5
    g.Cell(2, 3) = 7
    g.Cell(2, 3) = g.Cell(2, 3) * 2
    Out g.Cell(1, 1), g.Cell(2, 3), g.Cell(3, 4), g.RowSum(2)
    Out g.Label(), g.Label(2)
    g.Label(2) = "second"
    Out g.Label(2)
    Dim c As New Collection
    Set g.Attachment(1) = c
    c.Add "x"
    Out g.Attachment(1).Count, g.Attachment(2) Is Nothing
    On Error Resume Next
    g.Cell(9, 9) = 1
    Out "out of range", Err.Number
End Sub
