VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CGrid"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mCells() As Double
Private mLabels(1 To 3) As String
Private mAttach(1 To 2) As Object

Public Sub Init(ByVal rows As Long, ByVal cols As Long)
    ReDim mCells(1 To rows, 1 To cols)
End Sub

Public Property Get Cell(ByVal r As Long, ByVal c As Long) As Double
    Cell = mCells(r, c)
End Property

Public Property Let Cell(ByVal r As Long, ByVal c As Long, ByVal v As Double)
    mCells(r, c) = v
End Property

Public Function RowSum(ByVal r As Long) As Double
    Dim c As Long
    For c = LBound(mCells, 2) To UBound(mCells, 2)
        RowSum = RowSum + mCells(r, c)
    Next
End Function

Public Property Get Label(Optional ByVal i As Long = 1) As String
    If mLabels(i) = "" Then Label = "label" & i Else Label = mLabels(i)
End Property

Public Property Let Label(Optional ByVal i As Long = 1, ByVal v As String)
    mLabels(i) = v
End Property

Public Property Get Attachment(ByVal i As Long) As Object
    Set Attachment = mAttach(i)
End Property

Public Property Set Attachment(ByVal i As Long, ByVal o As Object)
    Set mAttach(i) = o
End Property
