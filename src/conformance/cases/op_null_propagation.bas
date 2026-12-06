' Null propagates through arithmetic and comparisons; And/Or with Null and & with Null.
Option Explicit

Sub Main()
    Dim n As Variant
    n = Null
    Out Fmt(n + 1), Fmt(n * 0), Fmt(n = n), Fmt(n <> 1), Fmt(-n)
    Out Fmt(n & "x"), Fmt("x" & n), Fmt(n & n)
    Out Fmt(n And False), Fmt(n And True), Fmt(n Or True), Fmt(n Or False), Fmt(Not n)
    Out Fmt(n Xor True), Fmt(n Eqv True), Fmt(False Imp n), Fmt(n Imp True)
    Out IsNull(n), IsNull(n + 1), IsNull(Len(n)), VarType(n)
    If n Then Out "then" Else Out "Null condition takes Else"
    If Not n Then Out "then" Else Out "Not Null also Else"
    Out Fmt(Left(n, 1)), Fmt(Trim(n)), Fmt(Abs(n)), Fmt(Int(n))
    On Error Resume Next
    Dim s As String
    s = n
    Out "Null into String", Err.Number
    Err.Clear
    Dim l As Long
    l = n
    Out "Null into Long", Err.Number
    Err.Clear
    Out Fmt(Left$(n, 1))
    Out "Left$ of Null", Err.Number
End Sub
