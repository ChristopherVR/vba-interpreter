' Events: RaiseEvent reaches a WithEvents listener, which can cancel the change through a ByRef argument.
Option Explicit

Sub Main()
    Dim src As New CSource
    Dim l As New CListener
    l.Attach src
    src.SetValue 5
    src.SetValue 150
    src.SetValue 7
    Out "value", src.Value
    Out "log", l.Log
    l.Detach
    src.SetValue 500
    Out "after detach", src.Value, l.Log
End Sub
