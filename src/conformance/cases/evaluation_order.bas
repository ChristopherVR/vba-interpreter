' The calls of a statement run before its plain variables are read.
Type R
F As Long
End Type
Dim g As Long, gv, gs As String, ga(2) As Long, k As New C, o As Object, w, r1 As R, col As New Collection, go As C
Function Ch() As Long
g = g + 1: gv = gv + 1: gs = gs & "x": ga(1) = ga(1) + 1: k.N = k.N + 1: r1.F = r1.F + 1: w(1) = w(1) + 1: Ch = 100
End Function
Function Id(x): Id = x: End Function
Sub Rs(): g = 1: gv = 1: gs = "1": ga(1) = 1: k.N = 1: r1.F = 1: w = Array(1, 1): End Sub
Sub Vv(ByVal a, ByVal b): Out a: End Sub
Sub Vr(a, b): Out a: End Sub
Sub Three(ByVal a, ByVal b, ByVal c): Out a, b, c: End Sub
Sub Main()
Dim x, y: Set o = k
Call Rs: Vv b:=Ch(), a:=g: Out "0"
Call Rs: Three g, Ch(), g: Out "1"
Call Rs: Three Id(g), Ch(), g: Out "2"
Call Rs: Three w(1), Ch(), w(1): Out "3"
Call Rs: Out g, Ch(), g, gv: Out "4"
Call Rs: Out w(1), Ch(), w(1): Out "5"
Call Rs: x = Array(g, Ch(), gv, w(1)): Out x(0), x(2), x(3): Out "6"
Call Rs: x = IIf(True, g, Ch()): Out x: Out "7"
Call Rs: x = Choose(1, gv, Ch()): Out x: Out "8"
Call Rs: x = Left(gs & "abc", Ch() - 97): Out x: Out "9"
Call Rs: ga(g) = Ch(): Out ga(1), ga(2): Out "10"
Call Rs: w(g) = Ch() - 0: Out w(1): Out "11"
Call Rs: x = ga(g + Ch() - 101): Out x: Out "12"
Call Rs: col.Add g, CStr(Ch()): Out col(1): col.Remove 1: Out "13"
Call Rs: For x = g To Ch() - 98: Out x: Next: Out "14"
Call Rs: x = Replace("a1", gs, Ch()): Out x: Out "15"
Call Rs: Select Case g: Case Ch() - 98: Out "two": Case Else: Out "else": End Select: Out "16"
Call Rs: x = Format(g, "0") & Ch(): Out x: Out "17"
End Sub
