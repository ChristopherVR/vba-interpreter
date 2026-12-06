VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CInventory"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Event BeforeMove(ByVal code As String, ByVal delta As Long, ByVal current As Long, Cancel As Boolean)
Public Event LowStock(ByVal code As String, ByVal qty As Long)
Private mItems As New Collection

Public Sub AddProduct(ByVal code As String, ByVal title As String, ByVal price As Currency, ByVal qty As Long)
    Dim p As New CProduct
    p.Code = code: p.Title = title: p.Price = price: p.Qty = qty
    mItems.Add p, code
End Sub

Private Function Find(ByVal code As String) As CProduct
    On Error GoTo missing
    Set Find = mItems(code)
    Exit Function
missing:
    Err.Raise vbObjectError + 404, "CInventory", "no product " & code
End Function

Public Sub Move(ByVal code As String, ByVal delta As Long)
    Dim p As CProduct, cancel As Boolean
    Set p = Find(code)
    RaiseEvent BeforeMove(p.Code, delta, p.Qty, cancel)
    If cancel Then Exit Sub
    p.Qty = p.Qty + delta
    If p.Qty < 5 Then RaiseEvent LowStock(p.Code, p.Qty)
End Sub

Public Function Report() As String
    Dim p As CProduct
    For Each p In mItems
        Report = Report & p.Code & " " & p.Title & " x" & p.Qty & "; "
    Next
End Function

Public Function TotalValue() As Currency
    Dim p As CProduct
    For Each p In mItems
        TotalValue = TotalValue + p.Qty * p.Price
    Next
End Function
