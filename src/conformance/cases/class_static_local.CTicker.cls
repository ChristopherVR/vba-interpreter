VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CTicker"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mId As Long

Private Sub Class_Initialize()
    Created = Created + 1
    mId = Created
End Sub

Public Function Tick() As String
    Static n As Long
    n = n + 1
    Tick = mId & ":" & n
End Function

Public Property Get Id() As Long
    Id = mId
End Property
