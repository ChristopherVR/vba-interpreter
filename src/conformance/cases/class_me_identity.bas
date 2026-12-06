' Me inside a class: passing it out, returning it for chaining and comparing identity with Is.
Option Explicit

Sub Main()
    Dim b As CBuilder
    Set b = New CBuilder
    b.Append("a").Append("b").Append("c")
    Out b.Text
    Out b.Self Is b, b.IsSame(b), b.IsSame(New CBuilder)
    Dim reg As New Collection
    b.RegisterIn reg
    Out reg.Count, reg(1) Is b
    Dim b2 As CBuilder
    Set b2 = b.Clone()
    Out b2 Is b, b2.Text
    b2.Append "d"
    Out b.Text, b2.Text
End Sub
