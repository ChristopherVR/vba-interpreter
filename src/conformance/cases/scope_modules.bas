' Public and Private members across modules, qualified access and the same name in two modules.
Option Explicit
Public Counter As Long
Private secret As String

Function Describe() As String
    Describe = "conformance"
End Function

Sub Main()
    Counter = 1
    ModB.Counter = 100
    Out Counter, ModB.Counter, Conformance.Counter
    Out Describe(), ModB.Describe(), Conformance.Describe()
    Out SharedTotal
    Bump
    Bump
    Out SharedTotal, ModB.SharedTotal
    Out ModB.Twice(21), Twice(4)
    Out ModB.ReadHidden()
    secret = "mine"
    Out secret
End Sub
