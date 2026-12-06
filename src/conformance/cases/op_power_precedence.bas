' Exponentiation: precedence above unary minus, left associativity and result types.
Option Explicit

Sub Main()
    Out -2 ^ 2, (-2) ^ 2, 2 ^ -1, 2 ^ 3 ^ 2, 2 ^ (3 ^ 2)
    Out Show(2 ^ 2), Show(CInt(3) ^ CInt(2)), Show(4 ^ 0.5), Show(0 ^ 0)
    Out 2 * 3 ^ 2, (2 * 3) ^ 2, 10 - 2 ^ 3, -3 ^ 2 + 1
    Out 8 ^ (1 / 3), (-8) ^ 3
    Out 1 + 2 * 3 - 4 / 2, (1 + 2) * (3 - 4) / 2, 7 \ 2 * 2, 7 Mod 4 \ 2
    Out 2 + 3 & 4, 2 & 3 + 4
    On Error Resume Next
    Dim r As Double
    r = (-8) ^ (1 / 3)
    Out "negative base, fractional exponent", Err.Number
End Sub
