Attribute VB_Name = "Conformance"
Option Explicit
Option Compare Text

Public Sub Main()
    Dim starts As Variant, compares As Variant, needles As Variant
    Dim st As Variant, mode As Variant, needle As Variant, result As Variant
    Dim i As Long, j As Long, k As Long
    starts = Array(-1, 0, 1, 4, Null)
    compares = Array(0, 1)
    needles = Array("A", "", Null)
    On Error Resume Next
    For i = 0 To UBound(starts)
        st = starts(i)
        For j = 0 To UBound(compares)
            mode = compares(j)
            For k = 0 To UBound(needles)
                needle = needles(k)
                result = Empty
                Err.Clear
                result = InStr(st, "abc", needle, mode)
                Out i, j, k, Err.Number, Show(result)
            Next k
        Next j
    Next i
    For i = 0 To UBound(starts)
        st = starts(i)
        For k = 0 To UBound(needles)
            needle = needles(k)
            result = Empty
            Err.Clear
            result = InStr(st, "", needle, vbBinaryCompare)
            Out "empty haystack", i, k, Err.Number, Show(result)
        Next k
    Next i
End Sub
