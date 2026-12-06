' Left, Right, Mid and Len with lengths past the end, zero lengths and invalid arguments.
Option Explicit

Sub Main()
    Dim s As String
    s = "Hello, World"
    Out Left(s, 5), Right(s, 5), Mid(s, 8), Mid(s, 8, 3), Len(s)
    Out "[" & Left(s, 0) & "]", Left(s, 100), "[" & Mid(s, 50) & "]", (Mid(s, 1, 0) = ""), (Right(s, 50) = s)
    Dim li As Integer, ll As Long, ld As Double, lv As Variant
    lv = 12345
    Out Len(""), Len(CStr(12345)), Len(li), Len(ll), Len(ld), Len(lv), Show(Len(Null))
    Out Show(Left("abc", 2)), Show(Left$("abc", 2)), Show(Mid(Null, 1)), Show(Right(Null, 1))
    Dim n As Long
    n = 42
    Out Left(n, 1), Mid(3.14159, 3, 2), Right(#1/2/2024#, 4)
    On Error Resume Next
    Out Left(s, -1)
    Out "negative length", Err.Number
    Err.Clear
    Out Mid(s, 0)
    Out "start 0", Err.Number
End Sub
