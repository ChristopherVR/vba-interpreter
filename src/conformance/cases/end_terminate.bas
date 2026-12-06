' End stops the program at once: does Class_Terminate run for objects a local or a module variable still holds?
Option Explicit
Private modObj As CTracer

Sub Inner()
    Dim o As CTracer
    Set o = New CTracer
    o.Tag = "inner local"
    Out "calling End"
    End
End Sub

Sub Main()
    Dim loc As CTracer
    Set modObj = New CTracer
    modObj.Tag = "module"
    Set loc = New CTracer
    loc.Tag = "main local"
    Inner
    Out "after Inner"
End Sub
