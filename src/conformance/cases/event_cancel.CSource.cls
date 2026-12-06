VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CSource"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Event Changing(ByVal newValue As Long, Cancel As Boolean)
Public Event Changed(ByVal x As Long)
Private mValue As Long

Public Sub SetValue(ByVal v As Long)
    Dim cancel As Boolean
    RaiseEvent Changing(v, cancel)
    If cancel Then
        Out "source: change to " & v & " cancelled"
        Exit Sub
    End If
    mValue = v
    RaiseEvent Changed(mValue)
End Sub

Public Property Get Value() As Long
    Value = mValue
End Property
