' ReDim with lower bounds, Preserve on the last dimension, multi-dimensional bounds and re-ReDim clearing.
Option Explicit

Sub Main()
    Dim a() As Long, i As Long
    ReDim a(2)
    Out LBound(a), UBound(a)
    For i = 0 To 2: a(i) = (i + 1) * 10: Next
    ReDim Preserve a(4)
    Out a
    ReDim Preserve a(1)
    Out a
    ReDim a(3)
    Out a
    ReDim a(-2 To 1)
    Out LBound(a), UBound(a)
    a(-2) = 7
    Out a(-2)

    Dim m() As String
    ReDim m(1 To 2, 0 To 3)
    Out LBound(m, 1), UBound(m, 1), LBound(m, 2), UBound(m, 2)
    m(2, 3) = "x"
    ReDim Preserve m(1 To 2, 0 To 5)
    Out m(2, 3), UBound(m, 2), "[" & m(1, 5) & "]"

    Dim v As Variant
    ReDim v(1 To 3)
    v(1) = "a": v(3) = 3
    Out Show(v)
    ReDim Preserve v(1 To 4)
    v(4) = True
    Out v
    Dim n As Long
    n = 2
    ReDim a(n * 2)
    Out UBound(a)
End Sub
