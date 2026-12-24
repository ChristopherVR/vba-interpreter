' Members of a class used in the wrong way through Object: errors 438, 450 and 451.
Sub Main()
Dim obj As Object, x: Set obj = New K
On Error Resume Next
x = obj.S0(1): Out "a", Err.Number: Err.Clear
obj.S0 1: Out "b", Err.Number: Err.Clear
x = obj.S0: Out "c", Err.Number, TypeName(x): Err.Clear
x = obj.S1: Out "d", Err.Number: Err.Clear
obj.S1: Out "e", Err.Number: Err.Clear
obj.S0 = 1: Out "f", Err.Number: Err.Clear
obj.S1 = 1: Out "g", Err.Number: Err.Clear
Set obj.S1 = obj: Out "h", Err.Number: Err.Clear
x = obj.F0(1): Out "i", Err.Number: Err.Clear
x = obj.F1: Out "j", Err.Number: Err.Clear
x = obj.F1(1, 2): Out "k", Err.Number: Err.Clear
obj.F0 = 1: Out "l", Err.Number: Err.Clear
obj.F1 = 1: Out "m", Err.Number: Err.Clear
x = obj.P0(1): Out "n", Err.Number: Err.Clear
obj.P0 = 1: Out "o", Err.Number: Err.Clear
Set obj.P0 = obj: Out "p", Err.Number: Err.Clear
x = obj.L0: Out "q", Err.Number: Err.Clear
obj.Fld = 1: Out "r", Err.Number: Err.Clear
x = obj.Fld(1): Out "s", Err.Number: Err.Clear
Set obj.Fld = obj: Out "t", Err.Number: Err.Clear
x = obj.Nope: Out "u", Err.Number: Err.Clear
obj.Nope = 1: Out "v", Err.Number: Err.Clear
End Sub
