' Class fields, methods, functions, private state and several independent instances.
Option Explicit

Sub Main()
    Dim a As CCounter, b As CCounter
    Set a = New CCounter
    Set b = New CCounter
    a.Name = "a"
    b.Name = "b"
    a.Increment
    a.Increment
    a.Add 10
    b.Increment
    Out a.Name, a.Value, b.Name, b.Value
    Out a.Describe(), b.Describe()
    Out a.Step, b.Step
    a.Step = 5
    a.Increment
    Out a.Value, a.History
    a.Reset
    Out a.Value, "[" & a.History & "]"
End Sub
