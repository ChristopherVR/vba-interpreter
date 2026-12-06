' Erase resets a fixed array's elements and deallocates a dynamic one.
Option Explicit

Sub Main()
    Dim f(1 To 3) As Long, s(2) As String, v(1) As Variant
    Dim d() As Long
    f(1) = 1: f(2) = 2: f(3) = 3
    s(0) = "a": s(2) = "c"
    v(0) = 5: v(1) = "q"
    Erase f, s, v
    Out f, LBound(f), UBound(f)
    Out "[" & s(0) & "]", Len(s(2))
    Out v
    ReDim d(4)
    d(4) = 9
    Erase d
    On Error Resume Next
    Dim u As Long
    u = UBound(d)
    Out "ubound err", Err.Number
    Err.Clear
    Dim va As Variant
    va = Array(1, 2)
    Erase va
    Out TypeName(va), IsArray(va), Err.Number
End Sub
