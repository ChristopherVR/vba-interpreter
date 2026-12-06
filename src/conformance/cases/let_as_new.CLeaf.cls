VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CLeaf"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Name As String
Private mValue As Variant

Private Sub Class_Initialize()
    Out "  init leaf"
End Sub

Public Property Get Value() As Variant
Attribute Value.VB_UserMemId = 0
    If IsObject(mValue) Then Set Value = mValue Else Value = mValue
End Property

Public Property Let Value(ByVal v As Variant)
    Out "  leaf let " & TypeName(v)
    If IsObject(v) Then Set mValue = v Else mValue = v
End Property
