VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CPerson"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mName As String
Private mAge As Long
Private mTags As Collection

Public Property Get Name() As String
    Name = mName
End Property

Public Property Let Name(ByVal v As String)
    v = Trim$(v)
    If Len(v) = 0 Then Err.Raise vbObjectError + 1, "CPerson.Name", "Name is required"
    mName = UCase$(Left$(v, 1)) & Mid$(v, 2)
End Property

Public Property Get Age() As Long
    Age = mAge
End Property

Public Property Let Age(ByVal v As Long)
    If v < 0 Or v > 150 Then Err.Raise 380, "CPerson", "Invalid age " & v
    mAge = v
End Property

Public Property Get IsAdult() As Boolean
    IsAdult = mAge >= 18
End Property

Public Property Get Tags() As Collection
    Set Tags = mTags
End Property

Public Property Set Tags(ByVal c As Collection)
    Set mTags = c
End Property

Public Property Get Initials() As String
    Initials = Left$(mName, 1) & "."
End Property
