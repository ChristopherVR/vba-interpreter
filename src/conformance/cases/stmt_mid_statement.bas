' The Mid statement replaces characters in place without changing the length.
Option Explicit

Sub Main()
    Dim s As String
    s = "abcdefgh"
    Mid(s, 3, 2) = "XY"
    Out s
    Mid(s, 7) = "12345"
    Out s
    Mid(s, 1, 3) = "q"
    Out s
    Mid$(s, 2) = "ZZ"
    Out s, Len(s)
    Dim f As String * 5
    f = "hello"
    Mid(f, 5, 1) = "!"
    Out f
    s = "abc"
    Mid(s, 2, 10) = "1234"
    Out s
    On Error Resume Next
    Mid(s, 0, 1) = "z"
    Out "start 0", Err.Number, s
    Err.Clear
    Mid(s, 4, 1) = "z"
    Out "start past end", Err.Number, s
End Sub
