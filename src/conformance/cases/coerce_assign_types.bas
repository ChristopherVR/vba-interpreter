' Assigning values of one type to variables of another converts them; failures raise 13 or 6.
Option Explicit

Sub Main()
    Dim b As Byte, i As Integer, l As Long, sg As Single, d As Double
    Dim c As Currency, s As String, t As Boolean, dt As Date, v As Variant
    d = "1.25": Out Show(d)
    l = "  42  ": Out Show(l)
    s = 3.5: Out Show(s)
    s = True: Out Show(s)
    t = "False": Out Show(t)
    sg = 1 / 3: Out Show(sg)
    d = sg: Out Show(d)
    c = 1 / 3: Out Show(c)
    dt = 45000: Out Show(dt)
    d = dt: Out Show(d)
    dt = "2024-03-15": Out Show(dt)
    i = "&H10": Out Show(i)
    l = "1e3": Out Show(l)
    v = CByte(7): Out Show(v)
    On Error Resume Next
    b = -1: Out "Byte -1", Err.Number: Err.Clear
    b = 256: Out "Byte 256", Err.Number: Err.Clear
    i = 40000: Out "Integer 40000", Err.Number: Err.Clear
    l = "abc": Out "Long abc", Err.Number: Err.Clear
    l = "": Out "Long empty string", Err.Number: Err.Clear
    dt = "not a date": Out "Date text", Err.Number: Err.Clear
    l = 1E+20: Out "Long 1E20", Err.Number: Err.Clear
End Sub
