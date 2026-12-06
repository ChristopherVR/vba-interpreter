' A text report: fixed-width columns padded with Space/Right, subtotals by group and a grand total.
Option Explicit

Private Type TSale
    Region As String
    Product As String
    Units As Long
    Price As Currency
End Type

Private sales() As TSale
Private count1 As Long

Private Sub AddSale(ByVal region As String, ByVal product As String, ByVal units As Long, ByVal price As Currency)
    count1 = count1 + 1
    ReDim Preserve sales(1 To count1)
    With sales(count1)
        .Region = region
        .Product = product
        .Units = units
        .Price = price
    End With
End Sub

Private Function PadRight(ByVal s As String, ByVal w As Long) As String
    PadRight = Left$(s & Space$(w), w)
End Function

Private Function PadLeft(ByVal s As String, ByVal w As Long) As String
    PadLeft = Right$(Space$(w) & s, w)
End Function

Private Function Money(ByVal c As Currency) As String
    Money = Format$(c, "#,##0.00")
End Function

Sub Main()
    AddSale "North", "Widget", 12, 2.5
    AddSale "North", "Gadget", 3, 19.99
    AddSale "South", "Widget", 40, 2.45
    AddSale "South", "Gizmo", 7, 105
    AddSale "South", "Gadget", 1, 21
    AddSale "West", "Gizmo", 2, 99.5
    Dim line As String, i As Long, current As String
    Dim subUnits As Long, subTotal As Currency, grandUnits As Long, grand As Currency
    Out PadRight("Region", 8) & PadRight("Product", 9) & PadLeft("Units", 6) & PadLeft("Amount", 12)
    Out String$(35, "-")
    For i = 1 To count1
        If sales(i).Region <> current Then
            If current <> "" Then
                Out PadRight("", 8) & PadRight("subtotal", 9) & PadLeft(CStr(subUnits), 6) & PadLeft(Money(subTotal), 12)
            End If
            current = sales(i).Region
            subUnits = 0
            subTotal = 0
        End If
        Dim amount As Currency
        amount = sales(i).Units * sales(i).Price
        subUnits = subUnits + sales(i).Units
        subTotal = subTotal + amount
        grandUnits = grandUnits + sales(i).Units
        grand = grand + amount
        Out PadRight(sales(i).Region, 8) & PadRight(sales(i).Product, 9) & PadLeft(CStr(sales(i).Units), 6) & PadLeft(Money(amount), 12)
    Next
    Out PadRight("", 8) & PadRight("subtotal", 9) & PadLeft(CStr(subUnits), 6) & PadLeft(Money(subTotal), 12)
    Out String$(35, "=")
    Out PadRight("TOTAL", 17) & PadLeft(CStr(grandUnits), 6) & PadLeft(Money(grand), 12)
    Out "average per unit", Format(grand / grandUnits, "0.0000")
End Sub
