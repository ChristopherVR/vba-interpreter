VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CAuditor"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private WithEvents inv As CInventory
Attribute inv.VB_VarHelpID = -1
Public Log As String
Public Alerts As String

Public Sub Attach(ByVal i As CInventory)
    Set inv = i
End Sub

Private Sub inv_BeforeMove(ByVal code As String, ByVal delta As Long, ByVal current As Long, Cancel As Boolean)
    If current + delta < 0 Then
        Cancel = True
        Log = Log & "refused " & code & delta & "; "
    Else
        Log = Log & "ok " & code & IIf(delta > 0, "+", "") & delta & "; "
    End If
End Sub

Private Sub inv_LowStock(ByVal code As String, ByVal qty As Long)
    Alerts = Alerts & code & "=" & qty & " "
End Sub
