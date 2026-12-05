Attribute VB_Name = "WordMacros"
Option Explicit

Sub AutoOpen()
    ' Runs when a document based on this template opens.
    ActiveWindow.View.Type = wdPrintView
End Sub

Public Sub ReplaceAll(ByVal findText As String, ByVal replaceText As String)
    With ActiveDocument.Content.Find
        .ClearFormatting
        .Replacement.ClearFormatting
        .Execute FindText:=findText, ReplaceWith:=replaceText, _
            Replace:=wdReplaceAll, Forward:=True, Wrap:=wdFindContinue, _
            MatchCase:=False, MatchWholeWord:=True
    End With
End Sub

Sub NumberHeadings()
    Dim para As Paragraph, n As Long
    For Each para In ActiveDocument.Paragraphs
        If para.Style = ActiveDocument.Styles(wdStyleHeading1) Then
            n = n + 1
            para.Range.InsertBefore CStr(n) & ". "
        ElseIf para.OutlineLevel = wdOutlineLevel2 Then
            para.Range.Font.Italic = True
        Else
            ' leave body text alone
        End If
    Next para
    Selection.HomeKey Unit:=wdStory
    Application.StatusBar = n & " headings numbered"
End Sub

Function WordCount(Optional doc As Document) As Long
    If doc Is Nothing Then Set doc = ActiveDocument
    WordCount = doc.Range.ComputeStatistics(wdStatisticWords)
End Function

Sub TableFromArray()
    Dim data As Variant, t As Table, r As Long, c As Long
    data = Array(Array("Name", "Qty"), Array("Apples", 3), Array("Pears", 5))
    Set t = ActiveDocument.Tables.Add(Range:=Selection.Range, NumRows:=UBound(data) + 1, NumColumns:=2)
    For r = 0 To UBound(data)
        For c = 0 To 1
            t.Cell(r + 1, c + 1).Range.Text = data(r)(c)
    Next c, r
    t.Rows(1).Range.Font.Bold = True
End Sub
