' Named arguments in any order, mixed with positional ones, with Optional parameters skipped.
Option Explicit

Function Box(ByVal w As Long, Optional ByVal h As Long = 1, Optional ByVal label As String = "box") As String
    Box = label & " " & w & "x" & h
End Function

Sub Log3(ByVal a As String, ByVal b As String, ByVal c As String)
    Out a & b & c
End Sub

Sub Main()
    Out Box(2)
    Out Box(w:=3, h:=4)
    Out Box(h:=5, w:=6)
    Out Box(7, label:="crate")
    Out Box(label:="bin", w:=8)
    Log3 c:="3", a:="1", b:="2"
    Call Log3("x", c:="z", b:="y")
    Dim s As String
    Out Replace(Expression:="a.b.c", Find:=".", Replace:="-", Count:=1)
End Sub
