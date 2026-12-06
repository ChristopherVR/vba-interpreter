' Matrix helpers on 2-D Double arrays: multiply, transpose, identity check and a determinant by elimination.
Option Explicit

Function MatMul(a() As Double, b() As Double) As Double()
    Dim r() As Double, i As Long, j As Long, k As Long
    If UBound(a, 2) <> UBound(b, 1) Then Err.Raise vbObjectError + 1, "MatMul", "shape mismatch"
    ReDim r(1 To UBound(a, 1), 1 To UBound(b, 2))
    For i = 1 To UBound(a, 1)
        For j = 1 To UBound(b, 2)
            For k = 1 To UBound(a, 2)
                r(i, j) = r(i, j) + a(i, k) * b(k, j)
            Next
        Next
    Next
    MatMul = r
End Function

Function Transpose(a() As Double) As Double()
    Dim r() As Double, i As Long, j As Long
    ReDim r(1 To UBound(a, 2), 1 To UBound(a, 1))
    For i = 1 To UBound(a, 1)
        For j = 1 To UBound(a, 2)
            r(j, i) = a(i, j)
        Next
    Next
    Transpose = r
End Function

Function Det(ByVal m As Variant) As Double
    Dim n As Long, i As Long, j As Long, k As Long, p As Long, f As Double, t As Double, d As Double
    n = UBound(m, 1)
    d = 1
    For i = 1 To n
        p = i
        For j = i + 1 To n
            If Abs(m(j, i)) > Abs(m(p, i)) Then p = j
        Next
        If m(p, i) = 0 Then Det = 0: Exit Function
        If p <> i Then
            For k = 1 To n
                t = m(i, k): m(i, k) = m(p, k): m(p, k) = t
            Next
            d = -d
        End If
        d = d * m(i, i)
        For j = i + 1 To n
            f = m(j, i) / m(i, i)
            For k = i To n
                m(j, k) = m(j, k) - f * m(i, k)
            Next
        Next
    Next
    Det = d
End Function

Function Show2D(m() As Double) As String
    Dim i As Long, j As Long, s As String
    For i = 1 To UBound(m, 1)
        s = s & "["
        For j = 1 To UBound(m, 2)
            s = s & m(i, j) & IIf(j < UBound(m, 2), " ", "")
        Next
        s = s & "]"
    Next
    Show2D = s
End Function

Function Fill(ByVal rows As Long, ByVal cols As Long, ByVal values As String) As Double()
    Dim r() As Double, v As Variant, i As Long, j As Long
    v = Split(values, " ")
    ReDim r(1 To rows, 1 To cols)
    For i = 1 To rows
        For j = 1 To cols
            r(i, j) = CDbl(v((i - 1) * cols + j - 1))
        Next
    Next
    Fill = r
End Function

Sub Main()
    Dim a() As Double, b() As Double, c() As Double
    a = Fill(2, 3, "1 2 3 4 5 6")
    b = Fill(3, 2, "7 8 9 10 11 12")
    c = MatMul(a, b)
    Out Show2D(c)
    Out Show2D(Transpose(a))
    Out Show2D(MatMul(b, a))
    Out Det(Fill(3, 3, "2 0 1 1 3 2 1 1 1")), Det(Fill(2, 2, "1 2 2 4")), Det(Fill(3, 3, "0 1 2 1 0 3 4 -3 8"))
    On Error Resume Next
    c = MatMul(a, a)
    Out "shape mismatch", Err.Number - vbObjectError, Err.Description
End Sub
