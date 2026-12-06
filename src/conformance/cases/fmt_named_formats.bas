' Format with named formats: General Number, Currency, Fixed, Standard, Percent, Scientific, Yes/No, True/False, On/Off.
Option Explicit

Sub Main()
    Dim v As Variant
    For Each v In Array(1234.5678, -0.5, 0, 1000000)
        Out v, "|", Format(v, "General Number"), "|", Format(v, "Currency"), "|", Format(v, "Fixed"), "|", Format(v, "Standard"), "|", Format(v, "Percent"), "|", Format(v, "Scientific")
    Next
    Out Format(0, "Yes/No"), Format(3, "Yes/No"), Format(0, "True/False"), Format(-1, "True/False"), Format(0, "On/Off"), Format(2, "On/Off")
    Out Format(1234.5), Format(0.1), Format(True), Format("text"), "[" & Format("") & "]"
End Sub
