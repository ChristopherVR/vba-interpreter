' Errors in class members: raised in a method, propagated through methods, 91 on Nothing and 438 late bound.
Option Explicit

Sub Main()
    Dim a As New CAccount
    a.Deposit 100
    On Error Resume Next
    a.Withdraw 500
    Out "withdraw", Err.Number - vbObjectError, Err.Source, Err.Description, a.Balance
    Err.Clear
    a.Transfer 250
    Out "transfer", Err.Number - vbObjectError, Err.Description, a.Balance
    Err.Clear
    Dim n As CAccount
    n.Deposit 1
    Out "method on Nothing", Err.Number
    Err.Clear
    Dim o As Object
    Set o = a
    o.Fly
    Out "late-bound missing method", Err.Number
    Err.Clear
    Out o.Balance
    o.Balance = 5
    Out "assign read-only property", Err.Number
    Err.Clear
    On Error GoTo 0
    Out "handled inside", a.SafeWithdraw(1000), a.Balance
    a.Withdraw 1000
End Sub
