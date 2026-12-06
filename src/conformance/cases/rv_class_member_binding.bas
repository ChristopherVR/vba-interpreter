' Early- and late-bound class members: Friend, Property Let argument order, a public field passed ByRef.
Option Explicit

Function L(ByVal tag As String) As Long
    Out " eval " & tag
    L = 2
End Function

Sub Main()
    Dim k As New CK, o As Object
    Set o = k
    Out "friend early"
    k.Fr
    Out "friend late"
    On Error Resume Next
    o.Fr
    Out "late friend error", Err.Number
    On Error GoTo 0
    Out "property let early"
    k.V(L("index")) = L("rhs")
    Out "property let late"
    o.V(L("index")) = L("rhs")
    Out "field byref"
    k.F = 1
    k.Bump k.F
    Out "F early", k.F
    o.Bump o.F
    Out "F late", k.F
End Sub
