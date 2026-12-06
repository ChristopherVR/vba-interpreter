' While/Wend, nested, and a condition that is Null (treated as False).
Option Explicit

Sub Main()
    Dim i As Long, j As Long, s As String
    While i < 3
        j = 0
        While j < i
            s = s & i & j & " "
            j = j + 1
        Wend
        i = i + 1
    Wend
    Out s
    i = 0
    While "1"
        i = i + 1
        If i > 2 Then GoTo done
    Wend
done:
    Out "string condition loops", i
    Dim v As Variant
    v = Null
    s = "skipped"
    While v
        s = "ran"
        v = False
    Wend
    Out s
End Sub
