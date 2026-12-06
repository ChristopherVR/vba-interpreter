' Assigning arrays copies them: typed dynamic arrays, Variant arrays and arrays stored in Variants.
Option Explicit

Sub Main()
    Dim a() As Long, b() As Long
    ReDim a(2)
    a(0) = 1: a(1) = 2: a(2) = 3
    b = a
    b(0) = 100
    Out a, b
    Dim v As Variant, w As Variant
    v = a
    w = v
    w(1) = 200
    Out v, w, TypeName(v)
    Dim fixedArr(1) As String
    fixedArr(0) = "x"
    v = fixedArr
    v(0) = "y"
    Out fixedArr(0), v(0), TypeName(v)
    Dim s() As String
    s = Split("p,q", ",")
    Dim t() As String
    t = s
    ReDim Preserve t(2)
    t(2) = "r"
    Out UBound(s), UBound(t)
    Dim e() As Long
    b = e
    Out "assigned an unallocated array", ArrayRank(b)
End Sub
