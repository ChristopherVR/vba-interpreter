' Integer arithmetic overflows in typed variables but widens in Variants.
Option Explicit

Sub Main()
    Dim i As Integer, j As Integer, l As Long, v As Variant, w As Variant
    On Error Resume Next
    i = 32767
    i = i + 1
    Out "Integer + 1", Err.Number, i
    Err.Clear
    i = 200: j = 200
    l = i * j
    Out "Integer * Integer into Long", Err.Number, l
    Err.Clear
    l = CLng(i) * j
    Out "CLng first", Err.Number, l
    Err.Clear
    v = CInt(32767)
    v = v + 1
    Out "Variant widens", Show(v)
    v = 2147483647
    v = v + 1
    Out "Long Variant widens", Show(v)
    w = CByte(255)
    w = w + 1
    Out "Byte Variant widens", Show(w)
    Dim b As Byte
    b = 255
    b = b + 1
    Out "Byte overflow", Err.Number, b
    Err.Clear
    l = 2147483647
    l = l + 1
    Out "Long overflow", Err.Number, l
    Err.Clear
    Out Show(32767 + 1), Show(-32768 - 1), Show(255 * 255)
    i = -32768
    i = -i
    Out "negate -32768", Err.Number, i
End Sub
