' Math functions: Int, Fix, Abs, Sgn, Sqr, Exp, Log, Atn, Sin, Cos, Tan and their result types.
Option Explicit

Sub Main()
    Out Int(3.7), Int(-3.7), Fix(3.7), Fix(-3.7), Int(-0.5), Fix(-0.5)
    Out Show(Int(CInt(3))), Show(Int(3.5)), Show(Int(CCur(3.5))), Show(Fix(CSng(-2.5))), Show(Int("4.5"))
    Out Abs(-5), Abs(5.5), Show(Abs(CInt(-3))), Show(Abs("-2")), Sgn(-3), Sgn(0), Sgn(0.001), Show(Sgn(-2.5))
    Out Sqr(16), Sqr(2), Exp(0), Exp(1), Log(1), Log(Exp(2)), Round(Log(100) / Log(10), 12)
    Out Round(Atn(1) * 4, 12), Round(Sin(0), 12), Round(Cos(0), 12), Round(Tan(Atn(1)), 12)
    Out Round(1.23456789, 4), Round(-1.5), Round(1234.5678, -2) 
End Sub
