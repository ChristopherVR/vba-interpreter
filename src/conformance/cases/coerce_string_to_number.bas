' Converting strings to numbers: CDbl, CLng, Val and implicit conversion accept different forms.
Option Explicit

Sub Main()
    Out CDbl("1.5"), CDbl(" 2 "), CDbl("1e2"), CDbl("-3.25"), CDbl("&HFF"), CDbl("&O17")
    Out CLng("1,234"), CDbl("$5.50"), CDbl("(12)"), CDbl("1.5D2")
    Out Val("12abc"), Val("  1 2 3"), Val("&HFF"), Val("1e2x"), Val("abc"), Val(""), Val("-.5")
    Out Val("1,234"), Val("3.14.15"), Val("&O17"), Val("  -  4"), Val("1d1")
    Out Show(Val("12")), Show(Val("&H7FFF")), Show(Val("&HFFFF")), Show(Val("&HFFFF&"))
    Out IsNumeric("1.5"), IsNumeric("1e5"), IsNumeric("abc"), IsNumeric(""), IsNumeric(" 7 "), IsNumeric("&H1F"), IsNumeric("1,000")
    Out IsNumeric(Empty), IsNumeric(Null), IsNumeric(True), IsNumeric("$1")
    On Error Resume Next
    Dim d As Double
    d = CDbl("1.5x")
    Out "CDbl 1.5x", Err.Number
    Err.Clear
    d = CDbl("")
    Out "CDbl empty", Err.Number
End Sub
