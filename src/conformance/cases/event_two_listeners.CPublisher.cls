VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CPublisher"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Event Message(ByVal text As String, count As Long)

Public Function Publish(ByVal text As String) As Long
    Dim n As Long
    RaiseEvent Message(text, n)
    Publish = n
End Function
