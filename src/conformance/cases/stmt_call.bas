' Calling Subs and Functions with and without Call, with parentheses, and discarding results.
Option Explicit
Private log As String

Sub Note(ByVal s As String)
    log = log & s & ";"
End Sub

Sub Two(ByVal a As Long, ByVal b As Long)
    log = log & (a + b) & ";"
End Sub

Function Twice(ByVal n As Long) As Long
    log = log & "twice" & n & ";"
    Twice = n * 2
End Function

Sub NoArgs()
    log = log & "none;"
End Sub

Sub Main()
    Note "a"
    Call Note("b")
    Note ("c")
    Two 1, 2
    Call Two(3, 4)
    Twice 5
    Call Twice(6)
    NoArgs
    Call NoArgs
    Call NoArgs()
    Out log
    Out Twice(Twice(1))
End Sub
