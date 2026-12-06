' Counting with a Collection keyed by word: existence check through an error, replace by remove and add.
Option Explicit

Function HasKey(ByVal c As Collection, ByVal k As String) As Boolean
    On Error Resume Next
    Dim v As Variant
    v = c(k)
    HasKey = (Err.Number = 0)
End Function

Sub Main()
    Dim words As Variant, w As Variant, counts As New Collection, order As New Collection
    words = Split("the cat and the hat and THE bat", " ")
    For Each w In words
        w = LCase(w)
        If HasKey(counts, w) Then
            Dim n As Long
            n = counts(w) + 1
            counts.Remove w
            counts.Add n, w
        Else
            counts.Add 1, w
            order.Add w
        End If
    Next
    Dim s As String
    For Each w In order
        s = s & w & "=" & counts(w) & " "
    Next
    Out Trim(s)
    Out counts.Count, HasKey(counts, "dog"), HasKey(counts, "Cat")
End Sub
