VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CLedgerAccount"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Id As String
Private mBalance As Currency
Private mHistory As String

Public Sub Deposit(ByVal amount As Currency)
    If amount <= 0 Then Err.Raise vbObjectError + 10, "Deposit", "amount must be positive"
    mBalance = mBalance + amount
    mHistory = mHistory & "+" & amount
End Sub

Public Sub Withdraw(ByVal amount As Currency)
    If amount <= 0 Then Err.Raise vbObjectError + 10, "Withdraw", "amount must be positive"
    If amount > mBalance Then Err.Raise vbObjectError + 11, "Withdraw", "insufficient funds in " & Id
    mBalance = mBalance - amount
    mHistory = mHistory & "-" & amount
End Sub

Public Sub AddInterest(ByVal rate As Double)
    Dim interest As Currency
    interest = mBalance * rate
    If interest > 0 Then
        mBalance = mBalance + interest
        mHistory = mHistory & "~" & interest
    End If
End Sub

Public Property Get Balance() As Currency
    Balance = mBalance
End Property

Public Property Get History() As String
    History = mHistory
End Property
