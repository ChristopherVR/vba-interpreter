' A late-bound call gives a typed ByRef parameter only a variable declared with that very type.
Sub Main()
Dim o As Object, i As Integer, d As Double, s As String, l As Long: Set o = New K
On Error Resume Next
i = 3: o.Show i: Out Err.Number, i: Err.Clear
d = 2.5: o.Show d: Out Err.Number, d: Err.Clear
s = "4": o.Show s: Out Err.Number, s: Err.Clear
l = 5: o.Show l: Out Err.Number, l: Err.Clear
o.Show "6": Out Err.Number: Err.Clear
o.Show 2.5: Out Err.Number: Err.Clear
o.Show (l): Out Err.Number: Err.Clear
o.Show "x": Out Err.Number: Err.Clear
End Sub
