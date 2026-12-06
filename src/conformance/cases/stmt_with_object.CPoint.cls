VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CPoint"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public X As Long
Public Y As Long

Public Function Describe() As String
    Describe = "(" & X & "," & Y & ")"
End Function

Public Function Clone() As CPoint
    Set Clone = New CPoint
    Clone.X = X
    Clone.Y = Y
End Function
