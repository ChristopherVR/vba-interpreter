' Order of evaluation of target indexes and the right-hand side in assignments.
Option Explicit
Dim arr(5) As Long
Dim c As Collection

Function L(ByVal tag As String) As Long
    Out " eval " & tag
    L = 1
End Function

Sub Main()
    Out "array element"
    arr(L("index")) = L("rhs")
    Out "two indexes"
    Dim m(3, 3) As Long
    m(L("i1"), L("i2")) = L("rhs")
    Out "variant array"
    Dim v As Variant
    v = Array(0, 0, 0)
    v(L("index")) = L("rhs")
    Out "call argument order"
    Out L("a") + L("b") * L("c")
End Sub
