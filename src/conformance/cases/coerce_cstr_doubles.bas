' CStr of Doubles and Singles: 15 (or 7) significant digits, E notation for large and small values.
Option Explicit

Sub Main()
    Out CStr(0.1 + 0.2), CStr(1 / 3), CStr(2 / 3), CStr(1E+15), CStr(1E+16), CStr(123456789012345#)
    Out CStr(1234567890123456#), CStr(0.0001), CStr(0.00001), CStr(1.5E-10), CStr(-1E+20)
    Out CStr(CSng(1) / 3), CStr(CSng(16777216)), CStr(CSng(123456789)), CStr(CSng(0.1))
    Out CStr(100#), CStr(1E+100), CStr(-0.5), CStr(3.14159265358979), CStr(2 ^ 53)
    Out CStr(1.79769313486231E+308), CStr(4.94065645841247E-324)
    Out Str(5), Str(-5), Str(0.5), "[" & Str(0) & "]"
    Dim d As Double
    d = 1234.5
    Out d, d * 1000000000000#, d / 1000000000
End Sub
