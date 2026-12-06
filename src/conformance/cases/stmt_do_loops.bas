' Do While/Until with the test before and after the body, Loop While/Until and Exit Do.
Option Explicit

Sub Main()
    Dim i As Long, s As String
    i = 0
    Do While i < 3
        i = i + 1
        s = s & i
    Loop
    Out s
    i = 10: s = ""
    Do While i < 3
        s = s & "never"
    Loop
    Out "[" & s & "]"
    i = 10: s = ""
    Do
        s = s & "once"
    Loop While i < 3
    Out s
    i = 0: s = ""
    Do Until i >= 4
        i = i + 2
        s = s & i
    Loop
    Out s
    i = 0: s = ""
    Do
        i = i + 1
        s = s & i
    Loop Until i = 5
    Out s
    i = 0
    Do
        i = i + 1
        If i = 7 Then Exit Do
    Loop
    Out "exit do at", i
    Dim j As Long
    i = 0: s = ""
    Do While i < 3
        i = i + 1
        j = 0
        Do
            j = j + 1
            If j > i Then Exit Do
            s = s & i & j & " "
        Loop
    Loop
    Out s
End Sub
