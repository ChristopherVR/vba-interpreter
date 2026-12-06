' Property Get, Let and Set in a standard module, with arguments and validation.
Option Explicit
Private mWidth As Long
Private mItems As Collection
Private mCells(1 To 3) As String

Property Get Width() As Long
    Width = mWidth
End Property

Property Let Width(ByVal v As Long)
    If v < 0 Then Err.Raise 5, , "Width must not be negative"
    mWidth = v
End Property

Property Get Items() As Collection
    If mItems Is Nothing Then Set mItems = New Collection
    Set Items = mItems
End Property

Property Set Items(ByVal c As Collection)
    Set mItems = c
End Property

Property Get Cell(ByVal i As Long) As String
    Cell = mCells(i)
End Property

Property Let Cell(ByVal i As Long, ByVal v As String)
    mCells(i) = UCase(v)
End Property

Sub Main()
    Width = 10
    Width = Width + 5
    Out "width", Width
    Items.Add "a"
    Items.Add "b"
    Out "items", Items.Count
    Dim c As New Collection
    c.Add "z"
    Set Items = c
    Out "after Set", Items.Count, Items(1)
    Cell(2) = "mid"
    Out "[" & Cell(1) & "]", Cell(2)
    On Error Resume Next
    Width = -1
    Out "invalid", Err.Number, Err.Description, Width
End Sub
