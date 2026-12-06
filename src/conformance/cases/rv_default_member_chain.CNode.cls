VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CNode"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Name As String
Public NextNode As CNode

Public Property Get Value() As Variant
Attribute Value.VB_UserMemId = 0
    If NextNode Is Nothing Then
        Value = Name
    Else
        Set Value = NextNode
    End If
End Property
