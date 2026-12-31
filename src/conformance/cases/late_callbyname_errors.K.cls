VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "K"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Sub Boom(ByVal n)
Err.Raise n, "Src", "Text", "file", 3
End Sub
Sub Conv()
Dim a As Long: a = "x"
End Sub
Property Get G()
Err.Raise vbObjectError + 5, "P", "get text"
End Property
Property Let G(v)
Err.Raise 1001, "P", "let text"
End Property
