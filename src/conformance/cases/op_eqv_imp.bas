' Eqv and Imp on Booleans and bitwise on integers, and precedence after Xor.
Option Explicit

Sub Main()
    Out True Eqv True, True Eqv False, False Eqv False
    Out True Imp False, False Imp True, False Imp False, True Imp True
    Out 12 Eqv 10, 12 Imp 10, Show(CByte(12) Eqv CByte(10))
    Out True Xor True Eqv False
    Out False Imp True Eqv False
    Out 3 > 2 Imp 1 > 2
End Sub
