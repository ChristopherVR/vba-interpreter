' Implements: calls through the interface reach the private Interface_Member implementations.
Option Explicit

Function TotalArea(shapes() As IShape) As Double
    Dim i As Long
    For i = LBound(shapes) To UBound(shapes)
        TotalArea = TotalArea + shapes(i).Area()
    Next
End Function

Sub Main()
    Dim c As CCircle, r As CRect
    Set c = New CCircle
    c.Radius = 1
    Set r = New CRect
    r.W = 2: r.H = 3
    Dim shapes(1) As IShape
    Set shapes(0) = c
    Set shapes(1) = r
    Dim i As Long
    For i = 0 To 1
        Out shapes(i).Name, Round(shapes(i).Area(), 4), TypeName(shapes(i))
    Next
    Out Round(TotalArea(shapes), 4)
    Out "class's own members", c.Radius, r.Describe()
    Dim s As IShape
    Set s = r
    s.Grow 2
    Out "scaled through interface", r.W, r.H, s.Area()
    On Error Resume Next
    Dim o As Object
    Set o = r
    Out o.Area()
    Out "interface member late bound on class", Err.Number
End Sub
