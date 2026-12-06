' ReDim Preserve may change only the last dimension's upper bound; other changes raise 9.
Option Explicit

Sub Main()
    Dim m() As Long
    ReDim m(1 To 2, 1 To 2)
    m(1, 1) = 11: m(2, 2) = 22
    ReDim Preserve m(1 To 2, 1 To 4)
    Out "last dimension grown", m(1, 1), m(2, 2), UBound(m, 2)
    On Error Resume Next
    ReDim Preserve m(1 To 3, 1 To 4)
    Out "first dimension", Err.Number, UBound(m, 1)
    Err.Clear
    ReDim Preserve m(1 To 2, 0 To 4)
    Out "last lower bound", Err.Number
    Err.Clear
    ReDim Preserve m(1 To 8)
    Out "rank change", Err.Number
    Err.Clear
    ReDim m(1 To 8)
    Out "plain ReDim may change rank", Err.Number, UBound(m)
    Dim v As Variant
    v = Array(1, 2, 3)
    ReDim Preserve v(1)
    Out v
    ReDim Preserve v(-1 To 1)
    Out "variant lower bound", Err.Number
End Sub
