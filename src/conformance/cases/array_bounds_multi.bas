' LBound and UBound with a dimension argument on 1-, 2- and 3-dimensional arrays, and the bad-dimension error.
Option Explicit

Sub Main()
    Dim a(5) As Long, b(1 To 3, -1 To 1) As String, c(2, 3, 4) As Double
    Out LBound(a), UBound(a), LBound(a, 1), UBound(a, 1)
    Out LBound(b), UBound(b), LBound(b, 2), UBound(b, 2)
    Out UBound(c, 1), UBound(c, 2), UBound(c, 3), ArrayRank(c)
    Dim r As Long, k As Long, total As Long
    For r = LBound(b, 1) To UBound(b, 1)
        For k = LBound(b, 2) To UBound(b, 2)
            b(r, k) = r & ":" & k
            total = total + 1
        Next
    Next
    Out total, b(3, -1), b(1, 1)
    c(2, 3, 4) = 1.5
    Out c(2, 3, 4), c(0, 0, 0)
    On Error Resume Next
    Out UBound(a, 2)
    Out "bad dimension", Err.Number
    Err.Clear
    Out b(4, 0)
    Out "out of range", Err.Number
    Err.Clear
    Dim vb As Variant
    vb = b
    Out vb(1)
    Out "wrong number of indexes", Err.Number
End Sub
