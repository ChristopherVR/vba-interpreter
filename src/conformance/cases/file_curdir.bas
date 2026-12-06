' ChDir and CurDir: relative paths follow the current folder, and .. goes back up.
Option Explicit

Sub Main()
    Dim base As String
    base = CurDir
    MkDir "one"
    MkDir "one\two"
    ChDir "one"
    Out Mid(CurDir, Len(base) + 1)
    Open "f.txt" For Output As #1
    Print #1, "x"
    Close #1
    ChDir "two"
    Out Mid(CurDir, Len(base) + 1)
    Out Dir("..\f.txt"), FileLen("..\f.txt")
    ChDir ".."
    ChDir ".\two\.."
    Out Mid(CurDir, Len(base) + 1)
    ChDir base
    Out Dir("one\f.txt"), CurDir = base
    On Error Resume Next
    ChDir "missing"
    Out Err.Number, Err.Description
End Sub
