' Permutations by recursive swapping, the next lexicographic permutation, and combinations of k items.
Option Explicit

Private result As String
Private count1 As Long

Private Sub Permute(a() As String, ByVal k As Long)
    Dim i As Long, t As String
    If k = UBound(a) Then
        count1 = count1 + 1
        result = result & Join(a, "") & " "
        Exit Sub
    End If
    For i = k To UBound(a)
        t = a(k): a(k) = a(i): a(i) = t
        Permute a, k + 1
        t = a(k): a(k) = a(i): a(i) = t
    Next
End Sub

Private Function NextPerm(ByVal s As String) As String
    Dim i As Long, j As Long, c() As String, n As Long, t As String
    n = Len(s)
    ReDim c(1 To n)
    For i = 1 To n: c(i) = Mid$(s, i, 1): Next
    i = n - 1
    Do While i >= 1
        If c(i) < c(i + 1) Then Exit Do
        i = i - 1
    Loop
    If i = 0 Then NextPerm = "": Exit Function
    j = n
    Do While c(j) <= c(i): j = j - 1: Loop
    t = c(i): c(i) = c(j): c(j) = t
    Dim lo As Long, hi As Long
    lo = i + 1: hi = n
    Do While lo < hi
        t = c(lo): c(lo) = c(hi): c(hi) = t
        lo = lo + 1: hi = hi - 1
    Loop
    For i = 1 To n: NextPerm = NextPerm & c(i): Next
End Function

Private Sub Combos(ByVal items As String, ByVal k As Long, ByVal start As Long, ByVal prefix As String)
    Dim i As Long
    If Len(prefix) = k Then
        result = result & prefix & " "
        Exit Sub
    End If
    For i = start To Len(items)
        Combos items, k, i + 1, prefix & Mid$(items, i, 1)
    Next
End Sub

Sub Main()
    Dim a() As String
    a = Split("a b c", " ")
    Permute a, 0
    Out count1, Trim(result)
    Dim p As String, n As Long
    p = "abcd"
    result = ""
    Do While p <> ""
        n = n + 1
        If n <= 5 Or n = 24 Then result = result & p & " "
        p = NextPerm(p)
    Loop
    Out n, Trim(result)
    result = ""
    Combos "abcde", 3, 1, ""
    Out Trim(result)
End Sub
