' For Each over 1-D, 2-D (column-major order) and Variant arrays; the loop variable is a copy.
Option Explicit

Sub Main()
    Dim a(1 To 4) As Long, x As Variant, s As String
    a(1) = 10: a(2) = 20: a(3) = 30: a(4) = 40
    For Each x In a
        s = s & x & " "
        x = 0
    Next
    Out s, a(1)
    Dim m(0 To 1, 0 To 2) As String, r As Long, c As Long
    For r = 0 To 1
        For c = 0 To 2
            m(r, c) = r & c
        Next
    Next
    s = ""
    For Each x In m
        s = s & x & " "
    Next
    Out s
    s = ""
    For Each x In Array("a", 1, True, Null)
        s = s & TypeName(x) & " "
    Next
    Out s
    For Each x In Array(1, 2, 3)
        If x = 2 Then Exit For
    Next
    Out "exited at", x
    Dim v As Variant
    v = Array()
    s = "none"
    For Each x In v
        s = "some"
    Next
    Out s
End Sub
