' Arrays inside Variants and jagged arrays: v(i)(j) indexing, IsArray, nested Array() and assignment into inner arrays.
Option Explicit

Sub Main()
    Dim j As Variant, i As Long, k As Long, s As String
    j = Array(Array(1, 2), Array(3, 4, 5), Array())
    For i = 0 To UBound(j)
        s = s & "row" & i & ":" & (UBound(j(i)) + 1) & " "
    Next
    Out s
    Out j(1)(2), IsArray(j), IsArray(j(0)), IsArray(j(0)(0))
    j(1)(0) = 30
    Out "inner write", j(1)(0)
    Dim rows(2) As Variant
    For i = 0 To 2
        Dim r() As Long
        ReDim r(i)
        For k = 0 To i
            r(k) = i * 10 + k
        Next
        rows(i) = r
    Next
    Out rows(0), rows(1), rows(2)
    Out TypeName(rows(1)), TypeName(rows)
    Dim m As Variant
    ReDim m(1, 1)
    m(1, 1) = Array("deep")
    Out m(1, 1)(0)
    Out IsArray(Empty), IsArray("abc"), IsArray(rows)
End Sub
