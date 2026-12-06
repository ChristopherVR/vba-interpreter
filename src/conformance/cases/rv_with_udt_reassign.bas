' A With block over a UDT variable writes to the variable, even after the variable is reassigned.
Option Explicit
Type P
    X As Long
    Y As Long
End Type

Sub Main()
    Dim a As P, b As P
    b.X = 7
    With a
        .X = 1
        a = b
        .Y = 2
        Out "in with", .X, .Y
    End With
    Out "a", a.X, a.Y
End Sub
