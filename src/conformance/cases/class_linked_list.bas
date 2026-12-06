' A singly linked list of node objects: append, prepend, reverse, find and walk.
Option Explicit
Private head As CNode

Sub Append(ByVal v As Variant)
    Dim n As New CNode, cur As CNode
    n.Value = v
    If head Is Nothing Then
        Set head = n
    Else
        Set cur = head
        Do Until cur.NextNode Is Nothing
            Set cur = cur.NextNode
        Loop
        Set cur.NextNode = n
    End If
End Sub

Sub Prepend(ByVal v As Variant)
    Dim n As New CNode
    n.Value = v
    Set n.NextNode = head
    Set head = n
End Sub

Function Walk() As String
    Dim cur As CNode
    Set cur = head
    Do While Not cur Is Nothing
        Walk = Walk & cur.Value & ">"
        Set cur = cur.NextNode
    Loop
    Walk = Walk & "nil"
End Function

Sub Reverse()
    Dim prev As CNode, cur As CNode, nxt As CNode
    Set cur = head
    Do While Not cur Is Nothing
        Set nxt = cur.NextNode
        Set cur.NextNode = prev
        Set prev = cur
        Set cur = nxt
    Loop
    Set head = prev
End Sub

Function Find(ByVal v As Variant) As Long
    Dim cur As CNode, i As Long
    Set cur = head
    Do While Not cur Is Nothing
        i = i + 1
        If cur.Value = v Then
            Find = i
            Exit Function
        End If
        Set cur = cur.NextNode
    Loop
End Function

Sub Main()
    Append 2
    Append 3
    Prepend 1
    Append "four"
    Out Walk()
    Reverse
    Out Walk()
    Out Find(3), Find("four"), Find(99)
End Sub
