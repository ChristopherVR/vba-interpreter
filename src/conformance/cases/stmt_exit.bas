' Exit Sub, Exit Function and Exit Property leave early with the values assigned so far.
Option Explicit
Private store As Long

Function Half(ByVal n As Long) As Long
    Half = -1
    If n Mod 2 <> 0 Then Exit Function
    Half = n \ 2
End Function

Function NoAssign(ByVal flag As Boolean) As String
    If flag Then Exit Function
    NoAssign = "assigned"
End Function

Sub Maybe(ByVal n As Long)
    If n < 0 Then
        Out "negative, leaving"
        Exit Sub
    End If
    Out "kept", n
End Sub

Property Get Stored() As Long
    If store = 0 Then
        Stored = 99
        Exit Property
    End If
    Stored = store
End Property

Property Let Stored(ByVal v As Long)
    If v < 0 Then Exit Property
    store = v
End Property

Sub Main()
    Out Half(10), Half(7)
    Out "[" & NoAssign(True) & "]", NoAssign(False)
    Maybe -1
    Maybe 4
    Out Stored
    Stored = -5
    Out Stored
    Stored = 12
    Out Stored
End Sub
