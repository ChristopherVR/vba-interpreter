VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CWrap"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mInner As Object

Public Property Get Inner() As Variant
Attribute Inner.VB_UserMemId = 0
    Set Inner = mInner
End Property

Public Property Set Inner(ByVal o As Object)
    Set mInner = o
End Property
