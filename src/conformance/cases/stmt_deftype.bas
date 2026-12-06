' DefInt and DefStr give undeclared-type variables and functions a default type by first letter.
DefInt I-K
DefStr S
DefDbl D

Function SName()
    SName = 42
End Function

Sub Main()
    Dim i, k, s, d, other
    i = 2.5
    k = 3.5
    s = 12
    d = 1
    Out Show(i), Show(k), Show(s), Show(d), Show(other)
    Out Show(SName())
    Dim n As Long
    n = 4
    Out Show(n)
End Sub
