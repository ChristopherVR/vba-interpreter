' Precedence: arithmetic, then concatenation, then comparison, then Not, And, Or, Xor.
Option Explicit

Function T(ByVal tag As String, ByVal r As Boolean) As Boolean
    Out "eval", tag
    T = r
End Function

Sub Main()
    Out 1 + 2 = 3, "a" & "b" = "ab", 2 * 3 > 5 And 1 < 2
    Out Not 1 = 2, Not 1 = 1 Or True, True Or False And False, (True Or False) And False
    Out 1 < 2 < 3, 3 > 2 > 1, 5 = 5 = True
    Out "No short-circuit:"
    Out T("left", False) And T("right", True)
    Out T("left", True) Or T("right", False)
End Sub
