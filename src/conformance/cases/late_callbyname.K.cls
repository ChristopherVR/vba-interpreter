VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "K"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Public N As Long
Sub L(x As Long)
Out "L", x: x = x + 1
End Sub
Sub S(): Out "S": End Sub
Property Get P(): Out "P": P = 5: End Property
Function F(): Out "F": F = 6: End Function
