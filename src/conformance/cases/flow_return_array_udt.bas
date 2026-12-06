' Functions returning typed arrays, Variant arrays and UDTs; the caller gets a copy.
Option Explicit

Private Type TStats
    Count As Long
    Total As Double
    Label As String
End Type

Function Squares(ByVal n As Long) As Long()
    Dim r() As Long, i As Long
    ReDim r(1 To n)
    For i = 1 To n
        r(i) = i * i
    Next
    Squares = r
End Function

Function Stats(ByRef values() As Double) As TStats
    Dim i As Long
    For i = LBound(values) To UBound(values)
        Stats.Count = Stats.Count + 1
        Stats.Total = Stats.Total + values(i)
    Next
    Stats.Label = "n=" & Stats.Count
End Function

Function Words() As String()
    Words = Split("red green blue", " ")
End Function

Sub Main()
    Dim a() As Long
    a = Squares(5)
    Out LBound(a), UBound(a), a(3), a(5)
    Out Squares(3)(2)
    Dim v() As Double
    ReDim v(2)
    v(0) = 1.5: v(1) = 2.5: v(2) = 6
    Dim s As TStats
    s = Stats(v)
    Out s.Count, s.Total, s.Label
    Out Stats(v).Total
    Dim w() As String
    w = Words()
    Out UBound(w), w(1), Words()(2)
    Dim b() As Long
    b = a
    b(1) = 999
    Out "copy", a(1), b(1)
End Sub
