' Format with numeric patterns: 0 and # placeholders, grouping, percent, scaling commas and sections.
Option Explicit

Sub Main()
    Out Format(3.14159, "0.00"), Format(3.145, "0.00"), Format(2.5, "0"), Format(3.5, "0"), Format(-2.5, "0")
    Out Format(1234567.891, "#,##0"), Format(1234567.891, "#,##0.00"), Format(0.5, "#.##"), Format(0, "#"), Format(0, "0.0")
    Out Format(0.256, "0%"), Format(0.256, "0.0%"), Format(7, "000"), Format(1234, "00"), Format(12, "#00.0#")
    Out Format(1234567, "#,##0,"), Format(1234567, "0.0,,"), Format(-5, "0;(0)"), Format(5, "0;(0)"), Format(0, "0;(0);zero")
    Out Format(-3.5, "0.0;neg 0.0;z"), Format(Null, "0;0;0;null"), "[" & Format(Empty, "0.00") & "]", Format("12.5", "0.000")
    Out Format(123.456, "0.0E+00"), Format(0.00123, "0.00E-0"), Format(-1, "#,##0.00"), Format(1E+15, "#,##0")
    Out Format(5, "\$0.00"), Format(5, """USD ""0"), Format(42, "0 \u\n\i\t\s"), Format(0.1 + 0.2, "0.00000000000000000")
End Sub
