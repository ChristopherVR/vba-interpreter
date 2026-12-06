' Let to an auto-instancing (Dim As New) variable creates the object and assigns through its
' default member: locals, module variables and array elements; reading one creates it too.
Option Explicit

Private mModLeaf As New CLeaf

Sub Main()
    Dim d As New CLeaf
    Out "declared"
    d = 5
    Out "as new", Show(d.Value)
    d = 6
    Out "again", Show(d.Value)
    Dim e As New CLeaf
    Dim v As Variant
    v = e
    Out "read as new", Show(v)
    Dim arr(1) As New CLeaf
    arr(1) = 7
    Out "array as new", Show(arr(1).Value)
    mModLeaf = 8
    Out "module as new", Show(mModLeaf.Value)
    Dim w As New CWrap
    v = w
    Out "as new wrap", Show(v)
    Dim s As String
    s = w
    Out "as new wrap string", s
    Dim f As New CLeaf
    f = w
    Out "as new from wrap", Show(f.Value)
    Set d = Nothing
    d = 9
    Out "recreated", Show(d.Value)
    On Error Resume Next
    Dim c As Object
    Set c = New Collection
    c = 5
    Out "let to collection", Err.Number, c.Count
    Err.Clear
End Sub
