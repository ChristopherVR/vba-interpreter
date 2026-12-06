VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CBuilder"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mText As String

Public Function Append(ByVal s As String) As CBuilder
    mText = mText & s
    Set Append = Me
End Function

Public Property Get Text() As String
    Text = mText
End Property

Public Property Get Self() As CBuilder
    Set Self = Me
End Property

Public Function IsSame(ByVal other As CBuilder) As Boolean
    IsSame = other Is Me
End Function

Public Sub RegisterIn(ByVal c As Collection)
    c.Add Me
End Sub

Public Function Clone() As CBuilder
    Dim n As New CBuilder
    n.Append mText
    Set Clone = n
End Function
