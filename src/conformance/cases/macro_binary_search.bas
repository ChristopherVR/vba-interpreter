' Binary search over a sorted array, reporting the index or the insertion point and the probe count.
Option Explicit

Private probes As Long

Function BinarySearch(a() As Long, ByVal target As Long) As Long
    Dim lo As Long, hi As Long, mid1 As Long
    lo = LBound(a): hi = UBound(a)
    probes = 0
    Do While lo <= hi
        probes = probes + 1
        mid1 = (lo + hi) \ 2
        If a(mid1) = target Then
            BinarySearch = mid1
            Exit Function
        ElseIf a(mid1) < target Then
            lo = mid1 + 1
        Else
            hi = mid1 - 1
        End If
    Loop
    BinarySearch = -(lo + 1)
End Function

Sub Main()
    Dim a(1 To 50) As Long, i As Long
    For i = 1 To 50
        a(i) = i * 3 + (i Mod 4)
    Next
    Dim t As Variant, r As Long
    For Each t In Array(4, 61, 153, 1, 100, 200, 75)
        r = BinarySearch(a, t)
        If r > 0 Then
            Out t, "found at", r, "probes", probes
        Else
            Out t, "missing, insert before", -r - 1, "probes", probes
        End If
    Next
End Sub
