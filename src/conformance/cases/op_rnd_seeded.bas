' Rnd is reproducible after reseeding with Rnd(-1) and Randomize n; Rnd(0) repeats the last value.
Option Explicit

Function Draw(ByVal n As Long) As String
    Dim i As Long
    For i = 1 To n
        Draw = Draw & Int(Rnd() * 1000) & " "
    Next
End Function

Sub Main()
    Dim first As String, second As String, r As Single
    Rnd -1
    Randomize 5
    first = Draw(6)
    Rnd -1
    Randomize 5
    second = Draw(6)
    Out first
    Out first = second
    r = Rnd()
    Out Rnd(0) = r, Rnd(0) = r
    Rnd -1
    Out Int(Rnd(-1) * 1000000), Int(Rnd(-2) * 1000000), Int(Rnd(-1) * 1000000)
    Rnd -1
    Randomize 42
    Out Draw(4)
    Rnd -1
    Out Draw(3)
    Out TypeName(Rnd()), Rnd() < 1, Rnd() >= 0
End Sub
