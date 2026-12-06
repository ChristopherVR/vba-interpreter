VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CStringBuilder"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mBuffer As String
Private mLength As Long
Public Grows As Long

Private Sub Class_Initialize()
    mBuffer = Space$(16)
End Sub

Public Sub Append(ByVal s As String)
    Dim need As Long
    need = mLength + Len(s)
    Do While need > Len(mBuffer)
        mBuffer = mBuffer & Space$(Len(mBuffer))
        Grows = Grows + 1
    Loop
    If Len(s) > 0 Then Mid$(mBuffer, mLength + 1, Len(s)) = s
    mLength = need
End Sub

Public Sub AppendLine(Optional ByVal s As String = "")
    Append s & vbCrLf
End Sub

Public Sub Clear()
    mLength = 0
End Sub

Public Function ToString() As String
    ToString = Left$(mBuffer, mLength)
End Function

Public Property Get Length() As Long
    Length = mLength
End Property

Public Property Get Capacity() As Long
    Capacity = Len(mBuffer)
End Property
