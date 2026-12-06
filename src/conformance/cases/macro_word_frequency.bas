' Word frequency: normalise text, count words in a Collection keyed by word, then sort by count and word.
Option Explicit

Private Function CleanText(ByVal s As String) As String
    Dim i As Long, ch As String, out1 As String
    s = LCase$(s)
    For i = 1 To Len(s)
        ch = Mid$(s, i, 1)
        If ch Like "[a-z']" Then out1 = out1 & ch Else out1 = out1 & " "
    Next
    CleanText = out1
End Function

Private Function TryGet(ByVal c As Collection, ByVal key As String, ByRef value As Variant) As Boolean
    On Error GoTo missing
    value = c(key)
    TryGet = True
    Exit Function
missing:
    TryGet = False
End Function

Sub Main()
    Dim text As String
    text = "The quick brown fox jumps over the lazy dog. The dog sleeps; the fox doesn't! " & _
           "A quick nap, a quick fox."
    Dim words As Variant, w As Variant, counts As New Collection, keys() As String, nKeys As Long, v As Variant
    words = Split(SquashSpaces(CleanText(text)), " ")
    For Each w In words
        If Len(w) > 0 Then
            If TryGet(counts, CStr(w), v) Then
                counts.Remove CStr(w)
                counts.Add v + 1, CStr(w)
            Else
                counts.Add 1, CStr(w)
                nKeys = nKeys + 1
                ReDim Preserve keys(1 To nKeys)
                keys(nKeys) = w
            End If
        End If
    Next
    Dim i As Long, j As Long, t As String, ci As Long, cj As Long
    For i = 1 To nKeys - 1
        For j = i + 1 To nKeys
            ci = counts(keys(i)): cj = counts(keys(j))
            If cj > ci Or (cj = ci And keys(j) < keys(i)) Then
                t = keys(i): keys(i) = keys(j): keys(j) = t
            End If
        Next
    Next
    Out "distinct words", nKeys
    For i = 1 To 6
        Out keys(i), counts(keys(i))
    Next
End Sub

Private Function SquashSpaces(ByVal s As String) As String
    Do While InStr(s, "  ") > 0
        s = Replace(s, "  ", " ")
    Loop
    SquashSpaces = Trim$(s)
End Function
