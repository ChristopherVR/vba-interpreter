VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "ThisWorkbook"
Attribute VB_Base = "0{00020819-0000-0000-C000-000000000046}"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = True
Attribute VB_Exposed = True
Attribute VB_TemplateDerived = False
Attribute VB_Customizable = True
Option Explicit

Private WithEvents App As Application
Attribute App.VB_VarHelpID = -1

Private Sub Workbook_Open()
    Set App = Application
    Me.Worksheets(1).Activate
    Application.StatusBar = "Opened " & Me.Name & " at " & Format(Now, "hh:nn")
End Sub

Private Sub Workbook_BeforeClose(Cancel As Boolean)
    If Not Me.Saved Then
        Select Case MsgBox("Save changes?", vbYesNoCancel + vbQuestion)
            Case vbYes: Me.Save
            Case vbCancel: Cancel = True
        End Select
    End If
End Sub

Private Sub App_WorkbookOpen(ByVal Wb As Workbook)
    Debug.Print "Opened: "; Wb.FullName
End Sub

Public Sub ShowSheets()
    Dim sh As Object
    For Each sh In Me.Sheets
        If TypeOf sh Is Worksheet Then Debug.Print sh.Name, sh.UsedRange.Address(False, False)
    Next
End Sub
