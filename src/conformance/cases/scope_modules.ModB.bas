Option Explicit
Public Counter As Long
Public SharedTotal As Long
Private hidden As String

Function Describe() As String
    Describe = "modb"
End Function

Sub Bump()
    SharedTotal = SharedTotal + 5
End Sub

Function Twice(ByVal n As Long) As Long
    Twice = n * 2
End Function

Function ReadHidden() As String
    hidden = hidden & "h"
    ReadHidden = "hidden=" & hidden
End Function
