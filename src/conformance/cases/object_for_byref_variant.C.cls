VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "C"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Public N
Public Held
Private col As Collection
Public F As Object
Property Get D() As Object
If col Is Nothing Then Set col = New Collection: col.Add 1: col.Add 2
Set D = col
End Property
Property Get DV()
Set DV = Me
End Property
Property Get I(k)
Set I = Me
End Property
Property Set Sub1(k, x)
Attribute Sub1.VB_UserMemId = 0
Out "set1", k: End Property
Property Get DI() As C: Set DI = Me: End Property
Sub Take(ByVal a As C, b As C): Out "take": End Sub
Private Sub Class_Terminate()
Out "bye", N
End Sub
