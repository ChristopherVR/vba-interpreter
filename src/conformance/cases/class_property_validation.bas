' Property Get/Let/Set with validation: errors raised in Property Let reach the caller's handler.
Option Explicit

Sub Main()
    Dim p As CPerson
    Set p = New CPerson
    p.Name = "  ann  "
    p.Age = 30
    Out p.Name, p.Age, p.IsAdult
    On Error Resume Next
    p.Age = -4
    Out "age -4", Err.Number, Err.Source, Err.Description, p.Age
    Err.Clear
    p.Name = ""
    Out "empty name", Err.Number, Err.Description, p.Name
    Err.Clear
    On Error GoTo 0
    Dim tags As New Collection
    tags.Add "x"
    Set p.Tags = tags
    tags.Add "y"
    Out "tags", p.Tags.Count, p.Tags Is tags
    Out "read-only property"
    On Error GoTo handler
    Out p.Initials
    p.Age = 200
    Out "not reached"
    Exit Sub
handler:
    Out "handler", Err.Number, Err.Description
End Sub
