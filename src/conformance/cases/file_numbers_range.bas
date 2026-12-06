' Which file numbers Open accepts.
Option Explicit

Sub Main()
    Dim n As Variant
    On Error Resume Next
    For Each n In Array(-1, 0, 1, 255, 256, 511, 512, 513, 1000, 32767, 32768)
        Err.Clear
        Open "f" & n & ".txt" For Output As #n
        Out n, Err.Number
        Close
    Next
End Sub
