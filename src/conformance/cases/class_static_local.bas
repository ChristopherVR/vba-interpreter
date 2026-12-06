' Static locals in class methods, Class_Initialize state and module-level counters shared across instances.
Option Explicit
Public Created As Long

Sub Main()
    Dim a As New CTicker, b As New CTicker
    Out a.Tick(), a.Tick(), b.Tick(), a.Tick()
    Out a.Id, b.Id, Created
    Dim c As CTicker
    Set c = New CTicker
    Out c.Id, c.Tick(), Created
End Sub
