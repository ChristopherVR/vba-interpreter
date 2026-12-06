' Err.Raise with custom numbers, vbObjectError offsets, sources and descriptions, and default descriptions.
Option Explicit

Sub Try(ByVal number As Long, Optional ByVal src As Variant, Optional ByVal desc As Variant)
    On Error Resume Next
    If IsMissing(src) And IsMissing(desc) Then
        Err.Raise number
    ElseIf IsMissing(desc) Then
        Err.Raise number, src
    Else
        Err.Raise number, src, desc
    End If
    Out Err.Number, "[" & Err.Description & "]", "[" & Err.Source & "]"
End Sub

Sub Main()
    Try 1000, "Mine", "custom thousand"
    Try vbObjectError + 42, "Obj", "object error"
    Out "offset", (vbObjectError + 42) - vbObjectError
    Try 9, "Arr"
    Try 13, , "my mismatch text"
    Try 30000, "S"
    Try 65535, "S", "max"
    On Error Resume Next
    Err.Raise 0
    Out "raise 0", Err.Number, Err.Description
    Err.Clear
    Err.Raise 70000
    Out "raise 70000", Err.Number
    Err.Clear
    Err.Description = "set by hand"
    Out "description without number", Err.Number, Err.Description
End Sub
