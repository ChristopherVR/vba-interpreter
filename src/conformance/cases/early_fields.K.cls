VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "K"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Public Arr
Public L As Long
Public Ob As Object
Public Property Get G()
G = Array(1, 2)
End Property
Public Property Get GO() As Object
Set GO = CreateObject("Scripting.Dictionary")
End Property
Public Sub Self()
On Error Resume Next
Me.Arr(1) = 7: Out Err.Number: Err.Clear
Arr(1) = 8: Out Err.Number: Err.Clear
Out Arr(1)
End Sub
