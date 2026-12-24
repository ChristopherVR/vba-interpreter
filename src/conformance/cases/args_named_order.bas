' The order in which arguments passed by name are evaluated.
Dim t As String
Function P(ByVal s)
t = t & s & ";": P = s
End Function
Sub S(ByVal a, ByVal b, ByVal c): End Sub
Sub R(a, b, c): End Sub
Function F(ByVal a, Optional ByVal b, Optional ByVal c): F = a: End Function
Sub Show(ByVal n)
Out n & " " & t: t = ""
End Sub
Sub Main()
Dim k As New C, o As Object, x: Set o = k
S c:=P("c"), a:=P("a"), b:=P("b"): Show "sub"
S P("a"), c:=P("c"), b:=P("b"): Show "mixed"
R c:=P("c"), a:=P("a"), b:=P("b"): Show "byref"
x = F(c:=P("c"), a:=P("a")): Show "function"
k.S c:=P("c"), a:=P("a"), b:=P("b"): Show "early"
x = k.F(c:=P("c"), a:=P("a")): Show "early function"
x = k.P(b:=P("b"), a:=P("a")): Show "early property"
o.S c:=P("c"), a:=P("a"), b:=P("b"): Show "late"
o.S P("a"), c:=P("c"), b:=P("b"): Show "late mixed"
x = o.F(c:=P("c"), a:=P("a")): Show "late function"
x = Replace(Replace:=P("r"), Find:=P("f"), Expression:=P("e")): Show "library"
End Sub
