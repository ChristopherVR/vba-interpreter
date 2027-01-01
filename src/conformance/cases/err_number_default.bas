' `Err = n` sets its default member, the number, and leaves the description alone.
Option Explicit

Private Function Twice(ByVal n As Long) As Long
    Twice = n * 2
End Function

Sub Main()
    Err = 11
    Out Err + 0, Err.Number, "[", Err.Description, "]"
    Let Err = Twice(5) + 1
    Out Err + 0, "[", Err.Source, "]"
    Err.Description = "mine"
    Err = 0
    Out Err + 0, "[", Err.Description, "]"
    Err = "13"
    Out Err + 1, Err.Description
    VBA.Err = 5
    Out Err + 0
    Err() = 7
    Out Err + 0
    On Error Resume Next
    Err = "zz"
    Out Err + 0, Err.Description
    Err = 99999999999#
    Out Err + 0, Err.Description
    If Err Then Out "yes"
    Err = 0
    If Err = 0 Then Out "no"
End Sub
