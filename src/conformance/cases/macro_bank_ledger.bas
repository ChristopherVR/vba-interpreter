' A ledger of accounts in classes: deposits, withdrawals and transfers with Currency, errors rolled back and monthly interest.
Option Explicit

Private accounts As Collection

Private Function Acct(ByVal id As String) As CLedgerAccount
    Set Acct = accounts(id)
End Function

Private Sub Transfer(ByVal fromId As String, ByVal toId As String, ByVal amount As Currency)
    Dim src As CLedgerAccount, dst As CLedgerAccount
    On Error GoTo failed
    Set src = Acct(fromId)
    Set dst = Acct(toId)
    src.Withdraw amount
    dst.Deposit amount
    Out "transfer", fromId, "->", toId, amount, "ok"
    Exit Sub
failed:
    Out "transfer", fromId, "->", toId, amount, "failed:", Err.Number, Err.Description
End Sub

Sub Main()
    Set accounts = New Collection
    Dim id As Variant, a As CLedgerAccount
    For Each id In Array("A", "B", "C")
        Set a = New CLedgerAccount
        a.Id = id
        accounts.Add a, id
    Next
    Acct("A").Deposit 1000
    Acct("B").Deposit 250.5
    Transfer "A", "B", 300.25
    Transfer "B", "C", 1000
    Transfer "A", "Z", 5
    Transfer "C", "A", 0
    Dim m As Long
    For m = 1 To 3
        For Each a In accounts
            a.AddInterest 0.015 / 12
        Next
    Next
    For Each a In accounts
        Out a.Id, a.Balance, a.History
    Next
End Sub
