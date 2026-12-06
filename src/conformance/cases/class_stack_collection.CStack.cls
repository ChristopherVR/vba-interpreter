VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CStack"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mItems As Collection

Private Sub Class_Initialize()
    Set mItems = New Collection
End Sub

Public Sub Push(ByVal v As Variant)
    mItems.Add v
End Sub

Public Function Pop() As Variant
    If mItems.Count = 0 Then Err.Raise vbObjectError + 513, "CStack", "Stack is empty"
    Pop = mItems(mItems.Count)
    mItems.Remove mItems.Count
End Function

Public Function Peek() As Variant
    Peek = mItems(mItems.Count)
End Function

Public Property Get Count() As Long
    Count = mItems.Count
End Property

Public Property Get IsEmpty() As Boolean
    IsEmpty = (mItems.Count = 0)
End Property
