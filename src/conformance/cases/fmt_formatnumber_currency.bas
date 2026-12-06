' FormatNumber, FormatCurrency and FormatPercent with digit counts, leading zero, parentheses and grouping.
Option Explicit

Sub Main()
    Out FormatNumber(1234.5678), FormatNumber(1234.5678, 0), FormatNumber(1234.5678, 3), FormatNumber(0.5, 2, vbFalse)
    Out FormatNumber(-1234.5, 1, , vbTrue), FormatNumber(1234567, 0, , , vbFalse), FormatNumber(2.5, 0), FormatNumber(3.5, 0)
    Out FormatCurrency(1234.5), FormatCurrency(-1234.5), FormatCurrency(0.125, 2), FormatCurrency(1234.5, 0)
    Out FormatPercent(0.1234), FormatPercent(0.1234, 0), FormatPercent(1.5, 1), FormatPercent(-0.05, 2, , vbTrue)
    Out FormatNumber("12.5", 1), Show(FormatNumber(1, 1))
    On Error Resume Next
    Out FormatNumber("abc")
    Out "FormatNumber text", Err.Number
End Sub
