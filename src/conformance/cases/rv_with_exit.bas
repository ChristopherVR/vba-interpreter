' When does a With block release its subject if the block is left by Exit For, Exit Sub or GoTo?
Option Explicit

Function NewT(ByVal tag As String) As CT
    Set NewT = New CT
    NewT.Tag = tag
End Function

Sub ExitSubInWith()
    With NewT("exit sub")
        Out " in with", .Tag
        Exit Sub
    End With
End Sub

Sub Main()
    Dim i As Long
    For i = 1 To 1
        With NewT("exit for")
            Out " in with", .Tag
            Exit For
        End With
    Next
    Out "after loop"
    ExitSubInWith
    Out "after ExitSubInWith"
    i = 0
again:
    With NewT("goto " & i)
        i = i + 1
        If i < 3 Then GoTo again
    End With
    Out "after goto loop"
End Sub
