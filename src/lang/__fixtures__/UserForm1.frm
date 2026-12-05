VERSION 5.00
Begin {C62A69F0-16DC-11CE-9E98-00AA00574A4F} UserForm1
   Caption         =   "Pick a sheet"
   ClientHeight    =   3015
   ClientLeft      =   120
   ClientTop       =   465
   ClientWidth     =   4560
   OleObjectBlob   =   "UserForm1.frx":0000
   StartUpPosition =   1  'CenterOwner
End
Attribute VB_Name = "UserForm1"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = True
Attribute VB_Exposed = False
Option Explicit

Public Chosen As String

Private Sub UserForm_Initialize()
    Dim sh As Worksheet
    For Each sh In ThisWorkbook.Worksheets
        Me.ListBox1.AddItem sh.Name
    Next
    If Me.ListBox1.ListCount > 0 Then Me.ListBox1.ListIndex = 0
End Sub

Private Sub cmdOK_Click()
    If Me.ListBox1.ListIndex < 0 Then
        MsgBox "Pick one.", vbExclamation
        Exit Sub
    End If
    Chosen = Me.ListBox1.Value
    Me.Hide
End Sub

Private Sub cmdCancel_Click()
    Chosen = vbNullString
    Unload Me
End Sub
