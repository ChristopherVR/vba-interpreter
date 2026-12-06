' Error-tolerant validation: each field converted under On Error Resume Next, failures logged with their error numbers.
Option Explicit

Private Type TOrder
    Id As Long
    Qty As Integer
    Price As Currency
    Due As Date
    Ok As Boolean
End Type

Private errorsLog As Collection

Private Sub LogError(ByVal rowNo As Long, ByVal field As String, ByVal value As Variant)
    errorsLog.Add "row " & rowNo & " " & field & "=" & Fmt(value) & " err " & Err.Number
    Err.Clear
End Sub

Private Function ParseOrder(ByVal rowNo As Long, ByVal line As String) As TOrder
    Dim f As Variant, o As TOrder
    f = Split(line, "|")
    On Error Resume Next
    o.Ok = True
    o.Id = CLng(f(0))
    If Err.Number <> 0 Then LogError rowNo, "id", f(0): o.Ok = False
    o.Qty = CInt(f(1))
    If Err.Number <> 0 Then LogError rowNo, "qty", f(1): o.Ok = False
    o.Price = CCur(f(2))
    If Err.Number <> 0 Then LogError rowNo, "price", f(2): o.Ok = False
    o.Due = CDate(f(3))
    If Err.Number <> 0 Then LogError rowNo, "due", f(3): o.Ok = False
    If o.Qty <= 0 And o.Ok Then
        Err.Raise vbObjectError + 1, , "quantity must be positive"
        errorsLog.Add "row " & rowNo & " rule: " & Err.Description
        Err.Clear
        o.Ok = False
    End If
    ParseOrder = o
End Function

Sub Main()
    Set errorsLog = New Collection
    Dim lines As Variant, i As Long, o As TOrder, okCount As Long, total As Currency
    lines = Array("1|5|9.99|2024-05-01", "2|x|1.50|2024-05-02", "3|70000|2|2024-05-03", "abc|1|1|2024-13-45", _
        "5|0|3|2024-06-01", "6|2|12.345678|2024-06-02", "7|3")
    For i = 0 To UBound(lines)
        o = ParseOrder(i + 1, lines(i))
        If o.Ok Then
            okCount = okCount + 1
            total = total + o.Qty * o.Price
            Out "row", i + 1, "ok", o.Id, o.Qty, o.Price, Format(o.Due, "yyyy-mm-dd")
        Else
            Out "row", i + 1, "rejected", errorsLog.Count, "errors so far"
        End If
    Next
    Out "valid", okCount, "total", total
    Dim e As Variant
    For Each e In errorsLog
        Out e
    Next
End Sub
