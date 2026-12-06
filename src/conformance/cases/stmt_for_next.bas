' For/Next: negative and fractional Step, counter after the loop, changing the counter, Exit For, Next j, i.
Option Explicit

Sub Main()
    Dim i As Long, j As Long, s As String
    For i = 1 To 5: s = s & i: Next
    Out s, "after", i
    s = ""
    For i = 10 To 1 Step -3: s = s & i & ",": Next i
    Out s, "after", i
    s = ""
    For i = 5 To 1: s = s & i: Next
    Out "[" & s & "]", i
    Dim d As Double
    s = ""
    For d = 0 To 1 Step 0.25: s = s & d & " ": Next
    Out s, d
    s = ""
    For i = 1 To 10
        If i = 3 Then i = 7
        s = s & i
    Next
    Out s, i
    For i = 1 To 100
        If i * i > 50 Then Exit For
    Next
    Out "exit at", i
    s = ""
    For i = 1 To 3
        For j = 1 To 2
            s = s & i & j & " "
    Next j, i
    Out s
    Dim lim As Long
    lim = 3
    s = ""
    For i = 1 To lim
        lim = 10
        s = s & i
    Next
    Out s
    Dim v As Variant
    For v = 1 To 2.5 Step 0.5: Next
    Out Show(v)
    Dim b As Byte
    s = ""
    For b = 250 To 254 Step 2: s = s & b & " ": Next
    Out s
End Sub
