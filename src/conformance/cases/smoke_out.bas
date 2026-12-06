' The harness itself: Out, Fmt and Show over simple values.
Sub Main()
    Dim v As Variant, a(1 To 3) As Long
    Out "hello", 42, 1.5, True
    Out Show(1), Show(70000), Show(2.5), Show("x"), Show(#1/2/2024#)
    Out v, Null, Nothing
    a(1) = 10: a(2) = 20: a(3) = 30
    Out a, Show(Array(1, "b"))
    Out
End Sub
