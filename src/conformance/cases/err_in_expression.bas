' An error in a function used inside an expression abandons the whole statement under Resume Next.
Option Explicit
Private calls As String

Function Fails(ByVal tag As String) As Long
    calls = calls & tag
    Err.Raise 1234
    Fails = 5
End Function

Function Fine(ByVal tag As String) As Long
    calls = calls & tag
    Fine = 1
End Function

Function Handled() As Long
    On Error Resume Next
    Handled = 10
    Handled = Handled + Fails("h")
    Handled = Handled + 1
End Function

Sub Main()
    Dim r As Long
    r = -1
    On Error Resume Next
    r = Fine("a") + Fails("b") + Fine("c")
    Out "r", r, "calls", calls, "err", Err.Number
    Err.Clear
    calls = ""
    Out "Out with failing argument", Fails("x")
    Out "calls", calls, Err.Number
    Err.Clear
    Out "Handled", Handled(), Err.Number
End Sub
