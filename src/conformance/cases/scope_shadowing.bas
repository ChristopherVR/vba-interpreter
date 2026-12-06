' Locals shadow module variables; the module name qualifies the hidden one; module state persists.
Option Explicit
Private total As Long
Public label As String

Sub AddLocal(ByVal n As Long)
    Dim total As Long
    total = total + n
    Out "local total", total, "module total", Conformance.total
End Sub

Sub AddModule(ByVal n As Long)
    total = total + n
End Sub

Function UseParamNamedLikeModule(ByVal label As String) As String
    UseParamNamedLikeModule = label & "/" & Conformance.label
End Function

Sub Main()
    AddModule 5
    AddLocal 1
    AddLocal 2
    AddModule 7
    Out "module total", total
    label = "module"
    Out UseParamNamedLikeModule("param")
End Sub
