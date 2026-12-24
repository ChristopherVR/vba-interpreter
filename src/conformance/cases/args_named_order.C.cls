VERSION 1.0 CLASS
BEGIN
  MultiUse = -1
END
Attribute VB_Name = "C"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Public Sub S(ByVal a, ByVal b, ByVal c)
End Sub
Public Function F(ByVal a, Optional ByVal b, Optional ByVal c)
F = a
End Function
Public Property Get P(ByVal a, ByVal b)
P = a
End Property
