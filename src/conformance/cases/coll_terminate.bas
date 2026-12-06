' A Collection holds references to its items: dropping the Collection itself (Set Nothing, a new Collection, scope exit) releases them.
Option Explicit

Private Function Tracer(ByVal tag As String) As CTracer
    Set Tracer = New CTracer
    Tracer.Tag = tag
End Function

Private Function MakeFilled(ByVal prefix As String) As Collection
    Dim c As New Collection
    c.Add Tracer(prefix & "1")
    c.Add Tracer(prefix & "2"), "k"
    Set MakeFilled = c
    Out "returning " & prefix
End Function

Private Sub LocalCollection()
    Dim c As Collection
    Set c = New Collection
    c.Add Tracer("local1")
    c.Add Tracer("local2")
    Out "leaving LocalCollection"
End Sub

Sub Main()
    Dim c As Collection
    Set c = New Collection
    c.Add Tracer("a")
    c.Add Tracer("b")
    c.Add Tracer("c"), Before:=1
    Out "added", c.Count
    Set c = Nothing
    Out "collection released"

    Dim keep As CTracer
    Set c = New Collection
    c.Add Tracer("d")
    c.Add Tracer("e")
    Set keep = c(2)
    Set c = New Collection
    Out "replaced, keep is " & keep.Tag
    Set keep = Nothing
    Out "released keep"

    LocalCollection
    Out "back from LocalCollection"

    Set c = MakeFilled("f")
    Out "returned", c.Count, c(1).Tag, c("k").Tag
    Dim v As Variant
    v = Empty
    Set v = c
    Set c = Nothing
    Out "still held by a Variant"
    v = 0
    Out "variant overwritten"

    Dim outer As New Collection
    Dim inner As New Collection
    inner.Add Tracer("inner")
    outer.Add inner
    outer.Add Tracer("outer")
    Set inner = Nothing
    Out "inner dropped from its variable"
    Set outer = Nothing
    Out "outer released"

    Dim a(1 To 2) As Collection
    Set a(1) = New Collection
    a(1).Add Tracer("in array")
    Erase a
    Out "array erased"

    Out MakeFilled("temp").Count
    Out "end of Main"
End Sub
