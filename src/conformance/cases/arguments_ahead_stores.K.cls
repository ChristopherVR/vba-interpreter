VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "K"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Function F1(x): Out "F": F1 = x: End Function
Function F1V(ByVal x): Out "F": F1V = x: End Function
Function F1L(ByVal x As Long) As Long: Out "F": F1L = x: End Function
Function F2(x, y): Out "F": F2 = x + y: End Function
Function F2V(ByVal x, ByVal y): Out "F": F2V = x + y: End Function
Function F2L(ByVal x As Long, ByVal y As Long): Out "F": F2L = x + y: End Function
Function F2T(x, y) As Long: Out "F": F2T = x + y: End Function
Property Get P(x): Out "get": P = x: End Property
Property Let P(x, y): Out "let", x, y: End Property
Property Get G(x): Out "G": G = x: End Property
Property Get G2(x, y): Out "G": G2 = x: End Property
Sub T2(a, b): Out "T2", a, b: End Sub
