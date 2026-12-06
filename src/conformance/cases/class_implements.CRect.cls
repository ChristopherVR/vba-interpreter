VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CRect"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Implements IShape
Public W As Double
Public H As Double

Public Function Describe() As String
    Describe = W & "x" & H
End Function

Private Function IShape_Area() As Double
    IShape_Area = W * H
End Function

Private Property Get IShape_Name() As String
    IShape_Name = "rect"
End Property

Private Sub IShape_Grow(ByVal factor As Double)
    W = W * factor
    H = H * factor
End Sub
