' Input # into Variants: the type each field gives (numbers, quoted strings, #TRUE#, #NULL#,
' dates, errors and unquoted text).
Option Explicit

Sub Main()
    Open "v.txt" For Output As #1
    Print #1, "1,70000,2.5,""q"",#TRUE#,#FALSE#,#NULL#,#2024-02-03#,#ERROR 7#,plain,,1e3,&H10, 3 ,-0"
    Close #1
    Dim v As Variant, i As Long
    Open "v.txt" For Input As #1
    For i = 1 To 15
        Input #1, v
        Out i, TypeName(v), "[" & Fmt(v) & "]"
    Next
    Out EOF(1)
    Close #1
End Sub
