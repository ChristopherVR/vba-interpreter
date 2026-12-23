' Every error number with a message of its own, and the help topic of each (Err.HelpContext).
Option Explicit

Sub Main()
    Dim n As Long, none As String
    none = Error(1)
    Out none
    On Error Resume Next
    For n = 1 To 1100
        Err.Raise n
        If Err.Description <> none Then Out n, Err.Description, Err.HelpContext, Error(n) = Err.Description
        If Err.Description = none And Err.HelpContext <> 1000095 Then Out n, Err.HelpContext
        Err.Clear
    Next
    Err.Raise 31001
    Out Err.Number, Err.Description, Err.HelpContext
End Sub
