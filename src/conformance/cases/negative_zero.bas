' A Double can be a negative zero: an exact half that Round takes to zero, and products of a zero.
Option Explicit

Sub Main()
    Dim x As Double, s As Single, v As Variant, z As Double
    Out CStr(Round(-0.5)), CStr(Round(-0.4)), CStr(Round(-0.5, 0)), CStr(Round(-0.05, 1)), CStr(Round(-0.04, 1))
    Out CStr(Round(-0.005, 2)), CStr(Round(-0.001, 2)), CStr(Round(-0.25, 0)), CStr(Round(-1.5)), CStr(Round(-0.45, 1))
    x = -0.5: s = -0.5: v = -0.5
    Out CStr(Round(x)), CStr(Round(s)), CStr(Round(v)), CStr(Round("-0.5")), CStr(Round("-0.4"))
    Out CStr(Round(CCur(-0.4))), CStr(Round(CDec(-0.4))), CStr(Round(CDbl("-0")))
    Out CStr(-0.3 * 0), CStr(0.3 * -0#), CStr(-2 * 0#), CStr(0 * -0.3), CStr(-5 * 0), CStr(0 / -5), CStr(-0.3 * 0 + 1)
    x = -0.3 * 0
    Out CStr(x), CStr(-x), CStr(x * 5), CStr(x + 0), CStr(x - 0), x = 0
    Out CStr(-z), CStr(Round(-0.5) * 2), CStr(Fix(-0.5)), CStr(CInt(-0.4)), FormatNumber(Round(-0.5), 1)
End Sub
