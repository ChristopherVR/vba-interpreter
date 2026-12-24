' When the left operand is read, if the right one changes it.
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
Dim x: Set o = k
Call Rs: x = g + Ch(): Out x: Out "0"
Call Rs: x = gv + Ch(): Out x: Out "1"
Call Rs: x = k.N + Ch(): Out x: Out "2"
Call Rs: x = r1.F + Ch(): Out x: Out "3"
Call Rs: x = o.N + Ch(): Out x: Out "4"
Call Rs: x = k.Q + Ch(): Out x: Out "5"
Call Rs: x = o.Q + Ch(): Out x: Out "6"
Call Rs: x = Len(gs) + Ch(): Out x: Out "7"
Call Rs: x = CLng(gv) + Ch(): Out x: Out "8"
Call Rs: x = -g + Ch(): Out x: Out "9"
Call Rs: x = gv + 0 + Ch(): Out x: Out "10"
Call Rs: x = w(1) + Ch(): Out x: Out "11"
Call Rs: x = ga(1) + Ch(): Out x: Out "12"
Call Rs: x = Id(g) + Ch(): Out x: Out "13"
Call Rs: x = g + Id(0) + Ch(): Out x: Out "14"
Call Rs: x = Id(0) + g + Ch(): Out x: Out "15"
Call Rs: x = gv + Id(0) + Ch(): Out x: Out "16"
Call Rs: x = CStr(g) + Ch(): Out x: Out "17"
Call Rs: x = (gv) + Ch(): Out x: Out "18"
Call Rs: x = Not g + Ch(): Out x: Out "19"
Call Rs: x = g * 2 + 1 + Ch(): Out x: Out "20"
Call Rs: x = ga(g) + 0 + Ch(): Out x: Out "21"
Call Rs: x = Str(g) + Ch(): Out x: Out "22"
Call Rs: x = Abs(g) + Ch(): Out x: Out "23"
Call Rs: x = IIf(True, g, 0) + Ch(): Out x: Out "24"
Call Rs: x = Array(g)(0) + Ch(): Out x: Out "25"
Call Rs: x = g + Ch() + gv: Out x: Out "26"
Call Rs: x = gv & Ch() & gv: Out x: Out "27"
Call Rs: x = gv + Ch() + g: Out x: Out "28"
Call Rs: x = g < Ch() - 99: Out x: Out "29"
Call Rs: x = gv < Ch() - 99: Out x: Out "30"
Call Rs: x = gv + gv + Ch(): Out x: Out "31"
End Sub
