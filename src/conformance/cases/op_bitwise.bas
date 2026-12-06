' And, Or, Xor and Not are bitwise on integers, logical on Booleans, and typed by their operands.
Option Explicit

Sub Main()
    Out 12 And 10, 12 Or 10, 12 Xor 10, Not 0, Not 5, Not -1
    Out Show(CByte(12) And CByte(10)), Show(Not CByte(5)), Show(CLng(1) Or 2), Show(1.6 And 3)
    Out Show(True And True), Show(True And 1), Show(True Or False), Show(Not True)
    Out &HFF And &HF0, &H8000 Or 1, &HFFFF& And &HFF00&
    Out (5 > 3) And (2 > 1), (5 > 3) Xor (2 > 1), Not (5 > 3) Or True
    Out 255 And -1, -2 And 7, Show(32767 Or 32768)
    Dim mask As Long, flags As Long
    flags = 0
    flags = flags Or 4
    flags = flags Or 1
    Out flags, (flags And 4) <> 0, (flags And 2) <> 0
    flags = flags And Not 4
    Out flags
End Sub
