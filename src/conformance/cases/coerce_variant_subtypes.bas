' How a Variant's subtype changes through assignment, arithmetic, concatenation and typed conversions.
Option Explicit

Sub Main()
    Dim v As Variant
    v = 1: Out Show(v)
    v = v + 0.5: Out Show(v)
    v = v * 2: Out Show(v)
    v = v & "": Out Show(v)
    v = v + 1: Out Show(v)
    v = CInt(v): Out Show(v)
    v = v * 10000: Out Show(v)
    v = v / v: Out Show(v)
    v = CCur(v) + 1: Out Show(v)
    v = v > 1: Out Show(v)
    v = v + 0: Out Show(v)
    v = #1/1/2024#: v = v + 1: Out Show(v)
    v = v - #1/1/2024#: Out Show(v)
    v = "5" * "4": Out Show(v)
    v = CByte(10) + CByte(5): Out Show(v)
    v = CByte(200) + 100: Out Show(v)
    v = CSng(1.5) + CLng(1): Out Show(v)
    v = 32767: v = v + 1: Out Show(v)
    v = -v: Out Show(v)
    v = Null: v = v + 1: Out Show(v)
End Sub
