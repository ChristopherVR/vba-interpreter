VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CK"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public F As Long
Private mV(5) As Long

Friend Sub Fr()
    Out " friend ran"
End Sub

Public Property Get V(ByVal i As Long) As Long
    V = mV(i)
End Property

Public Property Let V(ByVal i As Long, ByVal x As Long)
    Out " let V", i, x
    mV(i) = x
End Property

Public Sub Bump(ByRef n As Variant)
    n = n + 1
End Sub
