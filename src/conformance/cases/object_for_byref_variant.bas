' An object variable given to a ByRef Variant parameter takes its value when the call ends.
Dim G, g1 As C
Function Mk(n) As C
Set Mk = New C: Mk.N = n
End Function
Function Arr(n): Arr = Array(Mk(n)): End Function
Sub S1(ParamArray p()): Set p(0) = Nothing: Out 1: p(1) = 0: Out 2: Set p(0) = Mk("c"): Out 3: End Sub
Sub S2(p): Set p = Nothing: Out 1, g1 Is Nothing: Set p = Mk("c"): Out 2, g1 Is Nothing: End Sub
Sub S3(p): p = 5: Out TypeName(p): End Sub
Sub S4(p): Set p = New Collection: Out TypeName(p): End Sub
Sub S5(p): S2 p: Out TypeName(p), g1 Is Nothing: End Sub
Sub S6(p As C): S2 p: Out TypeName(p), g1 Is Nothing: End Sub
Sub S7(p): Set p = Nothing: Err.Raise 5: End Sub
Sub S8(ParamArray p()): G = p: Set p(0) = Nothing: Out "in": End Sub
Sub KeepIt(ParamArray p()): G = p: End Sub
Sub Main()
Dim x, o As C, l As Object, v, h As New C, b, f
On Error Resume Next
Set o = Mk("a"): S1 o, Arr("b"): Out "/0", Err.Number: Err.Clear
Set o = Nothing: Out "/1", Err.Number: Err.Clear
Set g1 = Mk("d"): S2 g1: Out "/2", Err.Number: Err.Clear
Out g1.N: Out "/3", Err.Number: Err.Clear
S3 g1: Out TypeName(g1): Out "/4", Err.Number: Err.Clear
S4 g1: Out TypeName(g1): Out "/5", Err.Number: Err.Clear
Set g1 = Mk("e"): S5 g1: Out "/6", Err.Number: Err.Clear
Set g1 = Mk("f"): S6 g1: Out "/7", Err.Number: Err.Clear
Set g1 = Mk("g"): S7 g1: Out g1 Is Nothing: Out "/8", Err.Number: Err.Clear
Set o = Mk("h"): KeepIt o: Out "/9", Err.Number: Err.Clear
G = 0: Out "/10", Err.Number: Err.Clear
Set o = Nothing: Out "/11", Err.Number: Err.Clear
End Sub
