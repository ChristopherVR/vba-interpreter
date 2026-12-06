' The same variable passed twice ByRef, and a module variable changed through a ByRef alias.
Option Explicit
Private g As Long

Sub AddBoth(a As Long, b As Long)
    a = a + 1
    b = b + 10
    Out "inside", a, b
End Sub

Sub TouchGlobal(x As Long)
    x = 50
    Out "global seen inside", g
    g = 60
    Out "x after global changed", x
End Sub

Sub Main()
    Dim n As Long
    n = 1
    AddBoth n, n
    Out "after", n
    g = 1
    TouchGlobal g
    Out "g", g
    Dim m As Long
    m = 5
    TouchGlobal (g)
    Out "g after copy", g
End Sub
