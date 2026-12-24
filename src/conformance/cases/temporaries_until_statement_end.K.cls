VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "K"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Public T
Sub Fail(a, b)
Err.Raise 5
End Sub
Sub FailV(ByVal a, ByVal b)
Err.Raise 5
End Sub
Private Sub Class_Terminate()
Out "bye" & T
End Sub
