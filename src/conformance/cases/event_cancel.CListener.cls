VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CListener"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private WithEvents src As CSource
Attribute src.VB_VarHelpID = -1
Public Log As String

Public Sub Attach(ByVal s As CSource)
    Set src = s
End Sub

Public Sub Detach()
    Set src = Nothing
End Sub

Private Sub src_Changing(ByVal newValue As Long, Cancel As Boolean)
    If newValue > 100 Then Cancel = True
    Log = Log & "?" & newValue
End Sub

Private Sub src_Changed(ByVal x As Long)
    Log = Log & "!" & x
End Sub
