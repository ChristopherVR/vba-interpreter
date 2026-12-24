' An element of an array in a Variant passed by reference locks the array (error 10).
Dim list() As Long, vs() As Variant
Function Clear() As Long
Erase list: Clear = 1: Out "cleared"
End Function
Function ClearV() As Long
Erase vs: ClearV = 1: Out "cleared"
End Function
Sub P(ParamArray a())
Out "p", UBound(a): Out a(0)
End Sub
Sub Q(a As Long, ByVal b As Long)
Out "q", a
End Sub
Sub Qv(ByVal a As Long, ByVal b As Long)
Out "qv", a
End Sub
Sub V1(a, ByVal b)
Out "v1", a
End Sub
Sub Main()
On Error Resume Next
ReDim list(2): list(1) = 7: Q list(1), Clear(): Out Err.Number: Err.Clear
ReDim list(2): list(1) = 7: Qv list(1), Clear(): Out Err.Number: Err.Clear
ReDim vs(2): vs(1) = 7: V1 vs(1), ClearV(): Out Err.Number: Err.Clear
ReDim vs(2): vs(1) = 7: P vs(1), ClearV(): Out Err.Number: Err.Clear
Dim o As Object: Set o = New K
ReDim list(2): list(1) = 7: o.V1 list(1), Clear(): Out Err.Number: Err.Clear
ReDim list(2): list(1) = 7: o.V2 list(1), Clear(): Out Err.Number: Err.Clear
End Sub
