' A class-based inventory: products in a keyed Collection, stock movements raising events, a listener that vetoes and logs.
Option Explicit

Sub Main()
    Dim inv As New CInventory
    Dim audit As New CAuditor
    audit.Attach inv
    inv.AddProduct "P1", "Pencil", 0.35, 100
    inv.AddProduct "P2", "Notebook", 2.1, 20
    inv.AddProduct "P3", "Stapler", 7.5, 3
    inv.Move "P1", -30
    inv.Move "P2", -25
    inv.Move "P3", -3
    inv.Move "P2", 10
    inv.Move "p1", -5
    On Error Resume Next
    inv.Move "P9", 1
    Out "unknown product", Err.Number - vbObjectError, Err.Description
    On Error GoTo 0
    Out inv.Report()
    Out "value", Format(inv.TotalValue(), "0.00")
    Out audit.Log
    Out "low stock alerts", audit.Alerts
End Sub
