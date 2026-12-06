' Arrays of UDTs and of objects: element fields, Set into object arrays and Nothing slots.
Option Explicit

Private Type TItem
    Name As String
    Qty As Long
    Tags(1 To 2) As String
End Type

Sub Main()
    Dim items(1 To 3) As TItem, i As Long
    For i = 1 To 3
        items(i).Name = "item" & i
        items(i).Qty = i * 2
        items(i).Tags(1) = "t" & i
    Next
    items(2).Tags(2) = "extra"
    Out items(1).Name, items(3).Qty, items(2).Tags(1), items(2).Tags(2), "[" & items(1).Tags(2) & "]"
    Dim copy As TItem
    copy = items(2)
    copy.Tags(1) = "changed"
    Out items(2).Tags(1), copy.Tags(1)
    Dim cols(2) As Collection
    Set cols(0) = New Collection
    Set cols(2) = cols(0)
    cols(2).Add "shared"
    Out cols(0).Count, cols(1) Is Nothing, cols(0) Is cols(2)
    Dim dyn() As TItem
    ReDim dyn(0)
    dyn(0).Name = "kept"
    ReDim Preserve dyn(2)
    dyn(2).Qty = 9
    Out dyn(0).Name, dyn(2).Qty, UBound(dyn)
End Sub
