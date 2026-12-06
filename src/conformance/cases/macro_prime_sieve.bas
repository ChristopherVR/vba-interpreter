' The sieve of Eratosthenes up to 2000, prime counts by range, twin primes and a factorisation helper.
Option Explicit

Function Sieve(ByVal n As Long) As Boolean()
    Dim composite() As Boolean, i As Long, j As Long
    ReDim composite(0 To n)
    composite(0) = True: composite(1) = True
    For i = 2 To Int(Sqr(n))
        If Not composite(i) Then
            For j = i * i To n Step i
                composite(j) = True
            Next
        End If
    Next
    Sieve = composite
End Function

Function Factor(ByVal n As Long) As String
    Dim p As Long, k As Long
    p = 2
    Do While p * p <= n
        k = 0
        Do While n Mod p = 0
            n = n \ p
            k = k + 1
        Loop
        If k > 0 Then Factor = Factor & p & IIf(k > 1, "^" & k, "") & "*"
        p = p + IIf(p = 2, 1, 2)
    Loop
    If n > 1 Then Factor = Factor & n & "*"
    Factor = Left$(Factor, Len(Factor) - 1)
End Function

Sub Main()
    Dim c() As Boolean, i As Long, n As Long, first As String, twins As Long, last As Long
    c = Sieve(2000)
    For i = 2 To 2000
        If Not c(i) Then
            n = n + 1
            If n <= 15 Then first = first & i & " "
            If last > 0 And i - last = 2 Then twins = twins + 1
            last = i
        End If
    Next
    Out "primes", n, "largest", last, "twin pairs", twins
    Out Trim(first)
    Dim lo As Long, cnt As Long, s As String
    For lo = 0 To 1500 Step 500
        cnt = 0
        For i = lo To lo + 499
            If Not c(i) Then cnt = cnt + 1
        Next
        s = s & lo & "-" & (lo + 499) & ":" & cnt & " "
    Next
    Out Trim(s)
    Out Factor(360), Factor(97), Factor(1001), Factor(65536), Factor(2147483646)
End Sub
