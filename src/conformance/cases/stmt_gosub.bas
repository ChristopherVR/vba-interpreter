' GoSub/Return within a procedure, nested GoSub, and Return without GoSub (error 3).
Option Explicit

Sub Main()
    Dim s As String, n As Long
    n = 2
    GoSub Twice
    GoSub Twice
    s = s & "back" & n
    Out s
    s = ""
    GoSub Outer
    Out s
    Out "now returning without GoSub"
    Return
    Exit Sub
Twice:
    n = n * 2
    s = s & n & ";"
    Return
Outer:
    s = s & "outer>"
    GoSub Inner
    s = s & "<outer"
    Return
Inner:
    s = s & "inner"
    Return
End Sub
