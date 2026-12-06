' On n GoTo and On n GoSub, including indexes past the list (falls through) and 0.
Option Explicit

Function Pick(ByVal n As Variant) As String
    On n GoTo L1, L2, L3
    Pick = "fell through"
    Exit Function
L1: Pick = "one": Exit Function
L2: Pick = "two": Exit Function
L3: Pick = "three"
End Function

Sub Main()
    Out Pick(1), Pick(2), Pick(3), Pick(4), Pick(0), Pick(2.6), Pick(1.5)
    Dim i As Long, s As String
    For i = 1 To 3
        On i GoSub A, B
        s = s & "|"
    Next
    Out s
    Out "negative:"
    Out Pick(-1)
    Exit Sub
A:  s = s & "a": Return
B:  s = s & "b": Return
End Sub
