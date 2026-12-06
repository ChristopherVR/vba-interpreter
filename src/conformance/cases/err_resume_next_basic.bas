' On Error Resume Next skips the failing statement; Err keeps the last error until cleared or replaced.
Option Explicit

Sub Main()
    Dim x As Long, y As Long
    On Error Resume Next
    x = 1
    y = x / 0
    Out "after division", Err.Number, Err.Description, y
    x = 2
    Out "Err survives successful statements", Err.Number
    Err.Clear
    Out "cleared", Err.Number, "[" & Err.Description & "]"
    y = CLng("bad")
    y = CInt(99999)
    Out "last error wins", Err.Number
    Err.Clear
    Dim a(2) As Long
    a(5) = 1
    Out "subscript", Err.Number
    Err.Number = 0
    Out "set Number to 0", Err.Number
    Out "statement continues", x
End Sub
