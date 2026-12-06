VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CAccount"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private mBalance As Currency

Public Sub Deposit(ByVal amount As Currency)
    mBalance = mBalance + amount
End Sub

Public Sub Withdraw(ByVal amount As Currency)
    If amount > mBalance Then Err.Raise vbObjectError + 1001, "CAccount.Withdraw", "Insufficient funds"
    mBalance = mBalance - amount
End Sub

Public Sub Transfer(ByVal amount As Currency)
    Withdraw amount
    Out "transfer done"
End Sub

Public Function SafeWithdraw(ByVal amount As Currency) As Boolean
    On Error GoTo failed
    Withdraw amount
    SafeWithdraw = True
    Exit Function
failed:
    SafeWithdraw = False
End Function

Public Property Get Balance() As Currency
    Balance = mBalance
End Property
