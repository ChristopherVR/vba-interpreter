VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "Circle"
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Implements IShape

Private Const PI As Double = 3.14159265358979
Private m_radius As Double

Private Function IShape_Area() As Double
    IShape_Area = PI * m_radius ^ 2
End Function

Private Property Get IShape_Name() As String
    IShape_Name = "Circle"
End Property

Public Property Let Radius(ByVal r As Double)
    If r < 0 Then Err.Raise 5, , "Radius must not be negative"
    m_radius = r
End Property

Public Function Describe(Optional ByVal digits As Integer = 2) As String
    Dim shape As IShape
    Set shape = Me
    Describe = shape.Name & " with area " & Round(shape.Area, digits)
End Function
