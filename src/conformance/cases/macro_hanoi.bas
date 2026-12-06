' Towers of Hanoi: the recursive move list for 4 discs and the move count for larger towers.
Option Explicit

Private moves As Long
Private log As String

Sub Hanoi(ByVal n As Integer, ByVal from As String, ByVal to1 As String, ByVal via As String, ByVal record As Boolean)
    If n = 0 Then Exit Sub
    Hanoi n - 1, from, via, to1, record
    moves = moves + 1
    If record Then log = log & n & from & to1 & " "
    Hanoi n - 1, via, to1, from, record
End Sub

Sub Main()
    Hanoi 4, "A", "C", "B", True
    Out moves
    Out RTrim(log)
    Dim n As Integer
    For n = 1 To 10
        moves = 0
        Hanoi n, "A", "C", "B", False
        log = log & ""
        If n Mod 3 = 1 Or n = 10 Then Out n, "discs", moves, "moves", moves = 2 ^ n - 1
    Next
End Sub
