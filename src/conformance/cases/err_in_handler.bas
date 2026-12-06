' An error raised inside an active handler is not caught by the same handler: it goes to the caller.
Option Explicit

Sub Worker()
    On Error GoTo h
    Err.Raise 5001, , "first"
    Exit Sub
h:
    Out " worker handler got", Err.Number
    Err.Raise 5002, , "second, from handler"
    Out " not reached"
End Sub

Sub RethrowWithContext()
    On Error GoTo h
    Dim x As Long
    x = 1 / 0
    Exit Sub
h:
    Err.Raise Err.Number, "RethrowWithContext", "context: " & Err.Description
End Sub

Sub Main()
    On Error GoTo caller
    Worker
    Out "not reached"
    Exit Sub
caller:
    Out "caller got", Err.Number, Err.Description
    Resume nextpart
nextpart:
    On Error Resume Next
    RethrowWithContext
    Out "rethrown", Err.Number, Err.Source, Err.Description
    On Error GoTo 0
    Worker
End Sub
