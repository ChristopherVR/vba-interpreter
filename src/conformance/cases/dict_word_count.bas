' Counting words with a text-compare Dictionary: a missing key reads as Empty, so d(w) = d(w) + 1 counts from 1.
Option Explicit

Sub Main()
    Dim d As Object, w As Variant, k As Variant
    Set d = CreateObject("Scripting.Dictionary")
    d.CompareMode = vbTextCompare
    For Each w In Split("the cat and The dog and THE bird", " ")
        d(w) = d(w) + 1
    Next
    For Each k In d.Keys
        Out k, d(k), TypeName(d(k))
    Next
    Out d.Count
    Dim best As String, n As Long
    For Each k In d
        If d(k) > n Then
            n = d(k)
            best = k
        End If
    Next
    Out best, n
End Sub
