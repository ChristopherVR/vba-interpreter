' GoSub used as a local subroutine from inside loops and conditionals, sharing the procedure's locals.
Option Explicit

Function Checksum(ByVal s As String) As String
    Dim i As Long, ch As Long, acc As Long, report As String
    For i = 1 To Len(s)
        ch = Asc(Mid$(s, i, 1))
        GoSub Mix
        If i Mod 4 = 0 Then GoSub Snapshot
    Next
    GoSub Snapshot
    Checksum = report
    Exit Function
Mix:
    acc = (acc * 31 + ch) Mod 65521
    Return
Snapshot:
    report = report & Hex$(acc) & " "
    Return
End Function

Sub Main()
    Out Checksum("hello world")
    Out Checksum("")
    Out Checksum("The quick brown fox")
End Sub
