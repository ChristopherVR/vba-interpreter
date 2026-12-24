' How long the array or collection lives that a For Each walks.
Public gk As K, gv
Function Mk(n) As K
Set Mk = New K: Mk.N = n
End Function
Function Arr(a, b): Arr = Array(Mk(a), Mk(b)): End Function
Function Co(a) As Collection: Set Co = New Collection: Co.Add Mk(a): End Function
Sub T1(): Dim v: For Each v In Arr(1, 2): Out "in": Next: Out "after": End Sub
Sub T2(): Dim v: For Each v In Arr(3, 4): Exit For: Next: Out "after": End Sub
Sub T3(): Dim v: For Each v In Co(5): Out "in": Next: Out "after": End Sub
Sub T4(): Dim v, i: For i = 1 To 2: For Each v In Arr(i, i + 5): Next: Out "after", i: Next: Out "end": End Sub
Sub T5(): Dim v: For Each v In Co(6): Exit For: Next: Out "after": End Sub
Sub T6(): Dim v, w: w = Arr(7, 8): For Each v In w: Next: w = 0: Out "after": End Sub
Sub T7(): Dim v, w As Collection: Set w = Co(9): For Each v In w: Next: Set w = Nothing: Out "after": End Sub
Sub T8(): Dim v, i: For i = 1 To 2: For Each v In Co(i): Next: Out "after", i: Next: Out "end": End Sub
Sub Main()
On Error Resume Next
Call T1: Out "/1"
Call T2: Out "/2"
Call T3: Out "/3"
Call T4: Out "/4"
Call T5: Out "/5"
Call T6: Out "/6"
Call T7: Out "/7"
Call T8: Out "/8"
End Sub
