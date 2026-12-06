' Class_Initialize and Class_Terminate run on New, Set Nothing, reassignment, the last reference and scope exit.
Option Explicit

Sub LocalScope()
    Dim t As CTracer
    Set t = New CTracer
    t.Tag = "local"
    Out "leaving LocalScope"
End Sub

Function Make(ByVal tag As String) As CTracer
    Set Make = New CTracer
    Make.Tag = tag
End Function

Sub Main()
    Dim a As CTracer, b As CTracer
    Out "creating a"
    Set a = New CTracer
    a.Tag = "a"
    Out "second reference"
    Set b = a
    Set a = Nothing
    Out "a cleared, b still holds it"
    Set b = Nothing
    Out "reassigning"
    Set a = Make("first")
    Set a = Make("second")
    Out "calling LocalScope"
    LocalScope
    Out "temporary object"
    Out Make("temp").Tag
    Out "collection holding one"
    Dim c As New Collection
    c.Add Make("in collection")
    c.Remove 1
    Out "end of Main"
    Set a = Nothing
End Sub
