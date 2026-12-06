' A realistic macro: write a CSV of orders, read it back, total by region and write a report.
Option Explicit

Sub Main()
    Dim regions As Collection, totals(1 To 3) As Currency, names(1 To 3) As String
    Dim region As String, item As String, qty As Long, price As Currency, i As Long, line As String
    names(1) = "North": names(2) = "South": names(3) = "West"
    Open "orders.csv" For Output As #1
    Write #1, "Region", "Item", "Qty", "Price"
    Write #1, "North", "Widget, large", 3, CCur(2.5)
    Write #1, "South", "Gadget", 10, CCur(1.25)
    Write #1, "North", "Gizmo", 1, CCur(99.99)
    Write #1, "West", "Widget, large", 7, CCur(2.5)
    Close #1
    Open "orders.csv" For Input As #1
    Line Input #1, line
    Do Until EOF(1)
        Input #1, region, item, qty, price
        For i = 1 To 3
            If names(i) = region Then totals(i) = totals(i) + qty * price
        Next
    Loop
    Close #1
    Open "report.txt" For Output As #2
    Print #2, "Region"; Tab(10); "Total"
    For i = 1 To 3
        Print #2, names(i); Tab(10); Format(totals(i), "0.00")
    Next
    Close #2
    Open "report.txt" For Input As #2
    Do Until EOF(2)
        Line Input #2, line
        Out line
    Loop
    Close #2
End Sub
