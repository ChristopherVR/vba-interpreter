VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CSubscriber"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private WithEvents pub As CPublisher
Attribute pub.VB_VarHelpID = -1
Private mName As String
Public Got As String

Public Sub Init(ByVal n As String, ByVal p As CPublisher)
    mName = n
    Set pub = p
End Sub

Private Sub pub_Message(ByVal text As String, count As Long)
    count = count + 1
    Got = Got & mName & ":" & text & ";"
End Sub
