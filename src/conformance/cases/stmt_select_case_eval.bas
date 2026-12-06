' The Select Case selector is evaluated once; Case expressions are evaluated in order until a match.
Option Explicit
Private log As String

Function Sel() As Long
    log = log & "S"
    Sel = 3
End Function

Function C(ByVal n As Long) As Long
    log = log & n
    C = n
End Function

Sub Main()
    Select Case Sel()
        Case C(1), C(2)
            Out "no"
        Case C(3), C(4)
            Out "matched three"
        Case C(5)
            Out "no"
    End Select
    Out log
    log = ""
    Select Case Sel()
        Case C(1) To C(5)
            Out "range"
    End Select
    Out log
End Sub
