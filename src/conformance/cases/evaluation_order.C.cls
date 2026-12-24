VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "C"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Public N As Long
Property Get Q() As Long: Q = N: End Property
Sub Late(ByVal a, ByVal b): Out a, b: End Sub
