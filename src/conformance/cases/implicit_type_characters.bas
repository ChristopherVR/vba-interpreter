' An undeclared variable first written with a type-declaration character keeps that type without it.
DefInt I-J

Sub Main()
    x% = 3.6
    Out x, x%, TypeName(x)
    s$ = 12: s = s & 3
    Out s, Len(s$), TypeName(s)
    n& = n& + 1: n = n + 1.6
    Out n, TypeName(n)
    For k% = 1 To 2: Out k: Next k
    Out k
    i = 7 / 2: j$ = i
    Out i, TypeName(i), j, TypeName(j)
    Call Bump(c@)
    Out c, TypeName(c)
End Sub

Sub Bump(v As Currency)
    v = v + 1.23456
End Sub
