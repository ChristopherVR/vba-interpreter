VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CWatcher"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private WithEvents timer As CTimerSim
Attribute timer.VB_VarHelpID = -1
Public Seen As String

Public Sub Watch(ByVal t As CTimerSim)
    Set timer = t
End Sub

Private Sub timer_Tick(ByVal n As Long)
    Seen = Seen & n
End Sub

Private Sub timer_Done(note As String)
    note = note & "+watched"
End Sub
