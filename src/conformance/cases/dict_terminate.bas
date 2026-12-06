' A Dictionary holds references to its items: Class_Terminate runs when Remove, RemoveAll or replacing an item drops the last one.
Option Explicit

Private Function Tracer(ByVal tag As String) As CTracer
    Set Tracer = New CTracer
    Tracer.Tag = tag
End Function

Sub Main()
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.Add "a", Tracer("a")
    d.Add "b", Tracer("b")
    Set d("c") = Tracer("c")
    d.Add "d", Tracer("d")
    Out "added", d.Count
    d.Remove "a"
    Out "removed a"
    Set d("b") = Nothing
    Out "replaced b"
    d("c") = 1
    Out "let over c"
    Dim keep As CTracer
    Set keep = d("d")
    d.RemoveAll
    Out "removed all"
    Set keep = Nothing
    Out "released keep"
    d.Add "e", Tracer("e")
    d.Add "f", Tracer("f")
    Set d = Nothing
    Out "dictionary released"
End Sub
