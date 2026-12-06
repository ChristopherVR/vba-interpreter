' A retry loop driven by an error handler: Resume retries until a counter allows success, then Resume Next.
Option Explicit
Private attempts As Long

Function Flaky(ByVal needed As Long) As String
    attempts = attempts + 1
    If attempts < needed Then Err.Raise 1000 + attempts, "Flaky", "attempt " & attempts & " failed"
    Flaky = "succeeded on attempt " & attempts
End Function

Function WithRetry(ByVal needed As Long, ByVal maxTries As Long) As String
    Dim tries As Long
    attempts = 0
    On Error GoTo retry
    WithRetry = Flaky(needed)
    Exit Function
retry:
    tries = tries + 1
    Out "  caught", Err.Number, Err.Description
    If tries < maxTries Then Resume
    WithRetry = "gave up after " & tries & " errors"
End Function

Sub Main()
    Out WithRetry(1, 3)
    Out WithRetry(3, 5)
    Out WithRetry(10, 2)
    Out "Err after giving up", Err.Number
End Sub
