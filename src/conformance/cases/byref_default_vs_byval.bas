' Parameters are ByRef by default; ByVal copies; changes flow back only through ByRef.
Option Explicit

Sub Bump(n As Long)
    n = n + 1
End Sub

Sub BumpVal(ByVal n As Long)
    n = n + 1
End Sub

Sub BumpExplicit(ByRef n As Long)
    n = n * 10
End Sub

Sub Rename(s As String, ByVal t As String)
    s = s & "!"
    t = t & "?"
End Sub

Sub BumpVariant(v As Variant)
    v = v + 1
End Sub

Sub Main()
    Dim a As Long, s As String, t As String
    a = 1
    Bump a
    Out "after Bump", a
    BumpVal a
    Out "after BumpVal", a
    BumpExplicit a
    Out "after BumpExplicit", a
    s = "x": t = "y"
    Rename s, t
    Out s, t
    Dim v As Variant
    v = 5
    BumpVariant v
    Out "variant", v
    Dim l As Long
    l = 7
    BumpVariant l
    Out "typed Long through ByRef Variant", l
End Sub
