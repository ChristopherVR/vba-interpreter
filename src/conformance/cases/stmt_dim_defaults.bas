' Default values of every declared type, Dim lists and Const expressions referencing other Consts.
Option Explicit
Private Const BASE As Long = 10
Private Const DOUBLED = BASE * 2
Private Const LABEL As String = "n=" & "x"
Private Const MIXED = DOUBLED + BASE / 4

Sub Main()
    Dim b As Byte, i As Integer, l As Long, s As Single, d As Double
    Dim c As Currency, dt As Date, str As String, bo As Boolean, v As Variant, o As Object
    Dim a, z As Integer
    Dim fs As String * 3
    Out Show(b), Show(i), Show(l), Show(s), Show(d)
    Out Show(c), Show(dt), Show(str), Show(bo), Show(v)
    Out o Is Nothing, TypeName(o), Show(a), Show(z)
    Out Len(fs), Asc(fs), Asc(Right(fs, 1))
    Out Show(BASE), Show(DOUBLED), Show(LABEL), Show(MIXED)
    Const LOCALC = DOUBLED - 1
    Out Show(LOCALC)
End Sub
