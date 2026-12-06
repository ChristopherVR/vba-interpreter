' Dropping a Dictionary releases its items and object keys: a new Dictionary in its variable, scope exit, a function result kept.
Option Explicit

Private Function Tracer(ByVal tag As String) As CTracer
    Set Tracer = New CTracer
    Tracer.Tag = tag
End Function

Private Function MakeFilled(ByVal prefix As String) As Object
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.Add "x", Tracer(prefix & "1")
    d.Add Tracer(prefix & "key"), prefix & "2"
    Set MakeFilled = d
    Out "returning " & prefix
End Function

Private Sub LocalDictionary()
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.Add 1, Tracer("local1")
    d.Add 2, Tracer("local2")
    Out "leaving LocalDictionary"
End Sub

Sub Main()
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.Add "a", Tracer("a")
    d.Add "b", Tracer("b")
    Set d = CreateObject("Scripting.Dictionary")
    Out "replaced"

    LocalDictionary
    Out "back from LocalDictionary"

    Set d = MakeFilled("f")
    Out "returned", d.Count, d("x").Tag
    Set d = Nothing
    Out "released"

    Dim c As New Collection
    Set d = CreateObject("Scripting.Dictionary")
    d.Add "t", Tracer("in dictionary in collection")
    c.Add d
    Set d = Nothing
    Out "dictionary held by a collection"
    Set c = Nothing
    Out "collection released"

    Out MakeFilled("temp").Count
    Out "end of Main"
End Sub
