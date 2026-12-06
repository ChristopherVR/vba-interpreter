' Totals an invoice and flags the lines over budget.
Sub Main()
    Dim items As Variant, prices As Variant
    Dim i As Long, total As Currency
    items = Array("Paper", "Toner", "Stapler")
    prices = Array(12.5, 89.99, 24)
    For i = LBound(items) To UBound(items)
        total = total + prices(i)
        If prices(i) > 50 Then
            Debug.Print items(i); " is over budget"
        End If
    Next i
    Debug.Print "Total: "; Format(total, "#,##0.00")
End Sub
