' Extra parentheses and expressions turn a ByRef argument into a temporary copy.
Option Explicit

Sub Twice(n As Long)
    n = n * 2
End Sub

Function TwiceF(n As Long) As Long
    n = n * 2
    TwiceF = n
End Function

Sub Main()
    Dim x As Long
    x = 3
    Twice (x)
    Out "Twice (x)", x
    Call Twice(x)
    Out "Call Twice(x)", x
    Twice x
    Out "Twice x", x
    Twice x + 0
    Out "Twice x + 0", x
    Call Twice((x))
    Out "Call Twice((x))", x
    Dim r As Long
    r = TwiceF(x)
    Out "r = TwiceF(x)", r, x
    r = TwiceF((x))
    Out "r = TwiceF((x))", r, x
    Twice 5
    Out "literal argument is fine"
End Sub
