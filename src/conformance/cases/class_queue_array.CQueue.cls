VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CQueue"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mData() As Variant
Private mHead As Long
Private mCount As Long

Private Sub Class_Initialize()
    ReDim mData(0 To 3)
End Sub

Public Sub Enqueue(ByVal v As Variant)
    If mCount = UBound(mData) + 1 Then Grow
    mData((mHead + mCount) Mod (UBound(mData) + 1)) = v
    mCount = mCount + 1
End Sub

Public Function Dequeue() As Variant
    Dequeue = mData(mHead)
    mHead = (mHead + 1) Mod (UBound(mData) + 1)
    mCount = mCount - 1
End Function

Private Sub Grow()
    Dim n() As Variant, i As Long, size As Long
    size = UBound(mData) + 1
    ReDim n(0 To size * 2 - 1)
    For i = 0 To mCount - 1
        n(i) = mData((mHead + i) Mod size)
    Next
    mData = n
    mHead = 0
End Sub

Public Property Get Count() As Long
    Count = mCount
End Property

Public Property Get Capacity() As Long
    Capacity = UBound(mData) + 1
End Property
