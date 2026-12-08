' Option Base 1 changes the default lower bound of Dim and ReDim; capture Array() and Split too.
Option Base 1
Option Explicit

Sub Main()
    Dim a(3) As Long, b() As String, c(0 To 2) As Long
    ReDim b(2)
    Out LBound(a), UBound(a), LBound(b), UBound(b), LBound(c)
    Dim v As Variant
    v = Array(10, 20, 30)
    Out "Array", LBound(v), UBound(v)
    v = VBA.Array(10, 20, 30)
    Out "VBA.Array", LBound(v), UBound(v), v(0)
    v = Array()
    Out "Empty Array", LBound(v), UBound(v)
    v = VBA.Array()
    Out "Empty VBA.Array", LBound(v), UBound(v)
    v = Split("x,y", ",")
    Out "Split", LBound(v), UBound(v)
    Dim m(2, 3) As Long
    Out LBound(m, 2), UBound(m, 2)
End Sub
