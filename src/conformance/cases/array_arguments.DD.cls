VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "DD"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Property Get It()
Attribute It.VB_UserMemId = 0
On Error GoTo x
V = Empty: Out "gone"
x: Out "e", Err.Number: It = 1
End Property
