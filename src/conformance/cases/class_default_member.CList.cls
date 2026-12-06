VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CList"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mItems() As String
Private mCount As Long

Public Function Item(ByVal i As Long) As String
Attribute Item.VB_UserMemId = 0
    Item = mItems(i)
End Function

Public Sub Push(ByVal s As String)
    mCount = mCount + 1
    ReDim Preserve mItems(1 To mCount)
    mItems(mCount) = s
End Sub

Public Property Get Count() As Long
    Count = mCount
End Property
