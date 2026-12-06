' Array(), LBound of Array() results, IsArray on different values, and arrays of Variants holding mixed types.
Option Explicit

Function Reverse(ByVal a As Variant) As Variant
    Dim r() As Variant, i As Long, n As Long
    n = UBound(a) - LBound(a)
    ReDim r(0 To n)
    For i = 0 To n
        r(i) = a(UBound(a) - i)
    Next
    Reverse = r
End Function

Function Sum2D(ByRef m() As Long) As Long
    Dim x As Variant
    For Each x In m
        Sum2D = Sum2D + x
    Next
End Function

Sub Main()
    Dim a As Variant
    a = Array(1, "two", 3.5, Null, Empty, True)
    Out a
    Out LBound(a), UBound(a), TypeName(a(1)), TypeName(a(3))
    Out Reverse(Array("x", "y", "z"))
    Dim m(1 To 2, 1 To 3) As Long, r As Long, c As Long
    For r = 1 To 2
        For c = 1 To 3
            m(r, c) = r * c
        Next
    Next
    Out Sum2D(m), Fmt(m)
    Dim e As Variant
    e = Array()
    Out UBound(e), LBound(e), IsArray(e)
End Sub
