' A custom collection class with a NewEnum member (VB_UserMemId = -4) supports For Each.
Option Explicit

Sub Main()
    Dim bag As New CBag
    bag.Add "red"
    bag.Add "green"
    bag.Add "blue"
    Dim x As Variant, s As String
    For Each x In bag
        s = s & x & ";"
    Next
    Out s, bag.Count
    Dim i As Long
    s = ""
    For Each x In bag
        i = i + 1
        If i = 2 Then Exit For
        s = s & x
    Next
    Out s, x
End Sub
