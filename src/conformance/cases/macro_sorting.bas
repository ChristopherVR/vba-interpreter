' Bubble sort and quicksort on numeric arrays, and insertion sort of UDT records by two keys.
Option Explicit

Private Type TPerson
    Name As String
    Age As Integer
End Type

Private Sub BubbleSort(a() As Long)
    Dim i As Long, j As Long, t As Long, swapped As Boolean, passes As Long
    For i = UBound(a) To LBound(a) + 1 Step -1
        swapped = False
        passes = passes + 1
        For j = LBound(a) To i - 1
            If a(j) > a(j + 1) Then
                t = a(j): a(j) = a(j + 1): a(j + 1) = t
                swapped = True
            End If
        Next
        If Not swapped Then Exit For
    Next
    Out "bubble passes", passes
End Sub

Private Sub QuickSort(a() As Long, ByVal lo As Long, ByVal hi As Long)
    Dim i As Long, j As Long, pivot As Long, t As Long
    i = lo: j = hi
    pivot = a((lo + hi) \ 2)
    Do While i <= j
        Do While a(i) < pivot: i = i + 1: Loop
        Do While a(j) > pivot: j = j - 1: Loop
        If i <= j Then
            t = a(i): a(i) = a(j): a(j) = t
            i = i + 1: j = j - 1
        End If
    Loop
    If lo < j Then QuickSort a, lo, j
    If i < hi Then QuickSort a, i, hi
End Sub

Private Sub InsertionSort(p() As TPerson)
    Dim i As Long, j As Long, cur As TPerson
    For i = LBound(p) + 1 To UBound(p)
        cur = p(i)
        j = i - 1
        Do While j >= LBound(p)
            If p(j).Age > cur.Age Or (p(j).Age = cur.Age And p(j).Name > cur.Name) Then
                p(j + 1) = p(j)
                j = j - 1
            Else
                Exit Do
            End If
        Loop
        p(j + 1) = cur
    Next
End Sub

Private Function JoinLongs(a() As Long) As String
    Dim i As Long
    For i = LBound(a) To UBound(a)
        JoinLongs = JoinLongs & a(i) & IIf(i < UBound(a), ",", "")
    Next
End Function

Sub Main()
    Dim a() As Long, b() As Long, i As Long, src As Variant
    src = Array(29, 3, 17, 3, -4, 88, 0, 12, 5, 41, 7, 7)
    ReDim a(0 To UBound(src))
    For i = 0 To UBound(src): a(i) = src(i): Next
    b = a
    BubbleSort a
    Out JoinLongs(a)
    QuickSort b, LBound(b), UBound(b)
    Out JoinLongs(b)
    Dim sorted() As Long
    sorted = a
    BubbleSort sorted
    Dim p(1 To 5) As TPerson
    p(1).Name = "Eve": p(1).Age = 31
    p(2).Name = "Bob": p(2).Age = 25
    p(3).Name = "Al": p(3).Age = 31
    p(4).Name = "Cy": p(4).Age = 19
    p(5).Name = "Ann": p(5).Age = 25
    InsertionSort p
    Dim s As String
    For i = 1 To 5
        s = s & p(i).Name & "(" & p(i).Age & ") "
    Next
    Out s
End Sub
