Attribute VB_Name = "ReportBuilder"
Option Explicit
Option Compare Text

' Builds a summary sheet from the data on the active sheet.
Private Const HEADER_ROW As Long = 1
Private Const SEPARATOR$ = ", "
Public Enum ReportStatus
    rsPending = 0
    rsDone
    rsFailed = -1
End Enum

Private Type RegionTotal
    Name As String
    Total As Currency
    Count As Long
End Type

Public Sub BuildReport()
    Dim ws As Worksheet, out As Worksheet
    Dim lastRow As Long, r As Long, i As Long
    Dim totals() As RegionTotal
    Dim found As Boolean
    Dim key As String, summary As String

    On Error GoTo Failed
    Application.ScreenUpdating = False
    Set ws = ActiveSheet
    lastRow = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row
    ReDim totals(0 To 0)

    For r = HEADER_ROW + 1 To lastRow
        key = Trim$(CStr(ws.Cells(r, 1).Value))
        If Len(key) = 0 Then GoTo NextRow
        found = False
        For i = LBound(totals) To UBound(totals)
            If totals(i).Name = key Then
                totals(i).Total = totals(i).Total + ws.Cells(r, 3).Value
                totals(i).Count = totals(i).Count + 1
                found = True
                Exit For
            End If
        Next i
        If Not found Then
            If Len(totals(UBound(totals)).Name) > 0 Then ReDim Preserve totals(0 To UBound(totals) + 1)
            With totals(UBound(totals))
                .Name = key
                .Total = ws.Cells(r, 3).Value
                .Count = 1
            End With
        End If
NextRow:
    Next r

    Set out = Worksheets.Add(After:=Worksheets(Worksheets.Count))
    out.Name = "Summary " & Format$(Date, "yyyy-mm-dd")
    With out
        .Range("A1:C1").Value = Array("Region", "Total", "Count")
        .Range("A1:C1").Font.Bold = True
        For i = 0 To UBound(totals)
            .Cells(i + 2, 1).Value = totals(i).Name
            .Cells(i + 2, 2).Value = totals(i).Total
            .Cells(i + 2, 3).Value = totals(i).Count
            summary = summary & totals(i).Name & SEPARATOR
        Next
        .Columns("A:C").AutoFit
    End With
    If Right$(summary, Len(SEPARATOR)) = SEPARATOR Then summary = Left$(summary, Len(summary) - Len(SEPARATOR))
    Debug.Print "Regions: "; summary; Tab(40); Now
    MsgBox "Report built for " & (UBound(totals) + 1) & " regions.", _
        vbInformation + vbOKOnly, _
        "Report"

CleanUp:
    Application.ScreenUpdating = True
    Exit Sub
Failed:
    MsgBox "Error " & Err.Number & ": " & Err.Description, vbCritical
    Resume CleanUp
End Sub

Public Function Grade(ByVal score As Double) As String
    Select Case score
        Case Is >= 90: Grade = "A"
        Case 80 To 89.999: Grade = "B"
        Case 70, 71, 72 To 79: Grade = "C"
        Case Else
            Grade = "F"
    End Select
End Function

Function JoinRange(rng As Range, Optional ByVal delimiter As String = ",") As String
    Dim cell As Range, parts As New Collection, item As Variant, s As String
    For Each cell In rng.Cells
        If Not IsEmpty(cell.Value) And Not IsError(cell.Value) Then parts.Add CStr(cell.Value)
    Next cell
    For Each item In parts
        s = s & IIf(Len(s) > 0, delimiter, "") & item
    Next
    JoinRange = s
End Function

Sub CountdownDemo()
    Dim n As Integer
    n = 3
    Do While n > 0
        Debug.Print n;
        n = n - 1
    Loop
    Do
        n = n + 1
    Loop Until n >= 3
    While n > 0: n = n - 1: Wend
    If n = 0 Then Debug.Print "liftoff" Else Debug.Print "abort"
End Sub
