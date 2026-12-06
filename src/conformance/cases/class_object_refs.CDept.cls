VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CDept"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Title As String
Public Staff As New Collection

Public Function Hire(ByVal n As String, ByVal salary As Currency) As CEmployee
    Dim e As New CEmployee
    e.Name = n
    e.Salary = salary
    Set e.Dept = Me
    Staff.Add e, n
    Set Hire = e
End Function

Public Property Get Payroll() As Currency
    Dim e As CEmployee
    For Each e In Staff
        Payroll = Payroll + e.Salary
    Next
End Property
