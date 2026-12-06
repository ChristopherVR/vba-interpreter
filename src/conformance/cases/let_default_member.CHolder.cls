VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CHolder"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Field As Variant
Public Text As String
Public Obj As CLeaf
Private mSlot As Variant

Public Property Let Slot(ByVal v As Variant)
    If IsObject(v) Then Set mSlot = v Else mSlot = v
End Property

Public Property Get Kind() As String
    Kind = TypeName(mSlot)
End Property
