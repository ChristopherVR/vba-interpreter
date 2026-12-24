' Nothing and other values without a simple value for the typed parameters of a late-bound call.
Sub Two(ByVal x As Long, ByVal y As Long)
End Sub
Sub Main()
Dim o As Object, v, e, d As New D, n As C, c As New C, k As New C, q As Long
Set o = c: Set v = Nothing: Set e = New C
On Error Resume Next
o.G v, e: Out Err.Number: Err.Clear
o.G v, d: Out Err.Number: Err.Clear
o.G e, v: Out Err.Number: Err.Clear
o.G n, e: Out Err.Number: Err.Clear
o.H v, e: Out Err.Number: Err.Clear
o.H v, d: Out Err.Number: Err.Clear
o.H "x", d: Out Err.Number: Err.Clear
o.H "x", e: Out Err.Number: Err.Clear
o.H d, "x": Out Err.Number: Err.Clear

o.P(v) = e: Out Err.Number: Err.Clear
o.P(e) = v: Out Err.Number: Err.Clear


End Sub
