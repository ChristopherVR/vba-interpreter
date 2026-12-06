VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CCounter"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Name As String
Public Step As Long
Private mValue As Long
Private mHistory As String

Private Sub Class_Initialize()
    Step = 1
End Sub

Public Sub Increment()
    Add Step
End Sub

Public Sub Add(ByVal n As Long)
    mValue = mValue + n
    Record n
End Sub

Private Sub Record(ByVal n As Long)
    If Len(mHistory) > 0 Then mHistory = mHistory & ","
    mHistory = mHistory & n
End Sub

Public Property Get Value() As Long
    Value = mValue
End Property

Public Property Get History() As String
    History = mHistory
End Property

Public Function Describe() As String
    Describe = Name & "=" & mValue
End Function

Public Sub Reset()
    mValue = 0
    mHistory = ""
End Sub
