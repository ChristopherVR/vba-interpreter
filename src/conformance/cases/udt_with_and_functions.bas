' UDTs in With blocks, passed to and returned from functions, and in arrays processed by a loop.
Option Explicit

Private Type TRect
    Left As Double
    Top As Double
    Width As Double
    Height As Double
End Type

Function MakeRect(ByVal l As Double, ByVal t As Double, ByVal w As Double, ByVal h As Double) As TRect
    With MakeRect
        .Left = l: .Top = t: .Width = w: .Height = h
    End With
End Function

Function Area(r As TRect) As Double
    Area = r.Width * r.Height
End Function

Function Union(a As TRect, b As TRect) As TRect
    Dim r As TRect
    r.Left = IIf(a.Left < b.Left, a.Left, b.Left)
    r.Top = IIf(a.Top < b.Top, a.Top, b.Top)
    r.Width = IIf(a.Left + a.Width > b.Left + b.Width, a.Left + a.Width, b.Left + b.Width) - r.Left
    r.Height = IIf(a.Top + a.Height > b.Top + b.Height, a.Top + a.Height, b.Top + b.Height) - r.Top
    Union = r
End Function

Sub Main()
    Dim rs(2) As TRect, i As Long, total As Double
    rs(0) = MakeRect(0, 0, 2, 3)
    rs(1) = MakeRect(1, 1, 4, 1)
    rs(2) = MakeRect(-1, 5, 1, 1)
    For i = 0 To 2
        total = total + Area(rs(i))
    Next
    Out "total area", total
    Dim u As TRect
    u = Union(rs(0), Union(rs(1), rs(2)))
    With u
        Out .Left, .Top, .Width, .Height, Area(u)
        .Width = .Width / 2
    End With
    Out u.Width
End Sub
