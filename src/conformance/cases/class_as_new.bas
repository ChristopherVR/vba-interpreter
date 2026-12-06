' Dim As New creates the object on first use, and again after Set Nothing; Is Nothing creates it too.
Option Explicit

Sub Main()
    Dim t As New CTracer
    Out "declared, nothing created yet"
    t.Tag = "first"
    Out "used", t.Tag
    Set t = Nothing
    Out "cleared"
    Out "Is Nothing:", t Is Nothing
    Out "tag after recreate", "[" & t.Tag & "]"
    Dim arr(1) As New CTracer
    Out "array of New declared"
    arr(1).Tag = "slot1"
    Out arr(1).Tag
End Sub
