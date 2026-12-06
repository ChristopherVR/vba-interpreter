' LSet and RSet pad or truncate into the existing length of a string, and LSet copies between UDTs.
Option Explicit

Private Type TA
    A As String * 4
    B As String * 2
End Type

Private Type TB
    All As String * 6
End Type

Sub Main()
    Dim s As String
    s = "1234567"
    LSet s = "ab"
    Out "[" & s & "]"
    RSet s = "ab"
    Out "[" & s & "]"
    LSet s = "abcdefghij"
    Out "[" & s & "]"
    RSet s = "abcdefghij"
    Out "[" & s & "]"
    Dim f As String * 5
    RSet f = "x"
    Out "[" & f & "]"
    Dim a As TA, b As TB
    b.All = "WXYZ12"
    LSet a = b
    Out "[" & a.A & "]", "[" & a.B & "]"
End Sub
