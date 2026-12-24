VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "C"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Public N
Public O As C
Public Sub Take(x)
  Out "take " & N
End Sub
Public Property Let P(i, x)
  Out "let " & N
End Property
Public Property Set S(i, x)
  Out "set " & x.N
End Property
Public Property Let L(i, x)
  Out "let " & x(0).N
End Property
Private Sub Class_Terminate()
  Out "t" & N
End Sub
