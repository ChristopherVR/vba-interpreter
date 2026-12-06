' Optional parameters with defaults, typed Optional without a default, and IsMissing on Variants.
Option Explicit

Function Greet(ByVal name As String, Optional ByVal greeting As String = "Hello", Optional ByVal times As Long = 1) As String
    Dim i As Long, s As String
    For i = 1 To times
        s = s & greeting & " " & name & ". "
    Next
    Greet = Trim(s)
End Function

Function Typed(Optional ByVal n As Long, Optional ByVal s As String, Optional ByVal b As Boolean, Optional ByVal d As Double) As String
    Typed = n & "|" & s & "|" & b & "|" & d
End Function

Function Missing(Optional ByVal v As Variant, Optional ByVal w As Variant = 7) As String
    Missing = IsMissing(v) & " " & IsMissing(w) & " " & w
End Function

Function PassOn(Optional v As Variant) As String
    PassOn = Missing(v)
End Function

Sub Main()
    Out Greet("Ann")
    Out Greet("Bob", "Hi")
    Out Greet("Cy", , 2)
    Out Greet("Di", "Yo", 3)
    Out Typed()
    Out Typed(5, "x")
    Out Missing(), Missing(1), Missing(, 2), Missing(Empty)
    Out "passed on", PassOn(), PassOn(3)
    Out TypeName(MissingValue()), VarType(MissingValue())
End Sub

Function MissingValue(Optional v As Variant) As Variant
    MissingValue = v
End Function
