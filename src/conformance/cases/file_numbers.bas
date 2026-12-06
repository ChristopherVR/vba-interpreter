' FreeFile, file numbers 1 to 511, numbers already in use, and the errors of bad numbers and modes.
Option Explicit

Sub Try(ByVal what As String)
    On Error Resume Next
    Select Case what
        Case "unopened": Print #7, "x"
        Case "zero": Open "z.txt" For Output As #0
        Case "big": Open "z.txt" For Output As #512
        Case "inuse": Open "z.txt" For Output As #1: Open "y.txt" For Output As #1
        Case "readmode": Open "z.txt" For Input As #2: Print #2, "x"
        Case "writemode": Open "z.txt" For Output As #3: Dim s As String: Line Input #3, s
        Case "getinput": Open "z.txt" For Input As #4: Dim b As Byte: Get #4, , b
        Case "closeunopened": Close #99
        Case "eofunopened": Dim e As Boolean: e = EOF(5)
    End Select
    Out what, Err.Number, Err.Description
    Close
End Sub

Sub Main()
    Out FreeFile, FreeFile(0), FreeFile(1)
    Open "a.txt" For Output As #1
    Out FreeFile
    Open "b.txt" For Output As #FreeFile
    Out FreeFile
    Open "c.txt" For Output As #256
    Out FreeFile(1)
    Close
    Out FreeFile
    Dim w As Variant
    For Each w In Array("unopened", "zero", "big", "inuse", "readmode", "writemode", "getinput", "closeunopened", "eofunopened")
        Try w
    Next
End Sub
