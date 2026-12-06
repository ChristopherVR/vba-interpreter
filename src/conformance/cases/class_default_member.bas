' A default member (VB_UserMemId = 0): property default for reads and writes, method default with arguments.
Option Explicit

Sub Main()
    Dim v As CValue
    Set v = New CValue
    v = 5
    Out v, v.Value, v + 1
    v = v * 3
    Out v
    Dim s As String
    s = v
    Out "string", s
    Dim x As Variant
    x = v
    Out TypeName(x), x
    Dim l As CList
    Set l = New CList
    l.Push "a"
    l.Push "b"
    l.Push "c"
    Out l(1), l(3), l.Item(2), l.Count
    Dim o As Object
    Set o = l
    Out "late bound", o(2)
    Out "compare", v = 15, v > 10
End Sub
