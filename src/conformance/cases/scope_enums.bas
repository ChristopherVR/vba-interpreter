' Enums with implicit, explicit, negative and expression values; qualified members and Long type.
Option Explicit

Private Enum Color
    Red
    Green
    Blue = 10
    Cyan
    Dark = -5
    Darker
End Enum

Public Enum Flags
    fNone = 0
    fRead = 1
    fWrite = 2
    fExec = 4
    fAll = fRead Or fWrite Or fExec
End Enum

Private Function Describe(ByVal c As Color) As String
    Select Case c
        Case Red: Describe = "red"
        Case Green: Describe = "green"
        Case Color.Blue: Describe = "blue"
        Case Else: Describe = "other " & c
    End Select
End Function

Sub Main()
    Out Red, Green, Blue, Cyan, Dark, Darker
    Out Color.Cyan, Flags.fAll, fAll And Not fWrite
    Out Describe(Green), Describe(Blue), Describe(Cyan), Describe(99)
    Dim c As Color
    Out Show(c), TypeName(Red)
    c = Blue + 1
    Out c = Cyan
    Dim f As Flags
    f = fRead Or fExec
    Out "flags", (f And fWrite) = 0, (f And fExec) = fExec
End Sub
