' VarType and TypeName for every simple type, arrays, objects and special values.
Option Explicit

Private Type TRec
    A As Long
End Type

Sub Main()
    Dim b As Byte, i As Integer, l As Long, sg As Single, d As Double, c As Currency
    Dim dt As Date, s As String, t As Boolean, v As Variant, o As Object, col As New Collection
    Out VarType(b), VarType(i), VarType(l), VarType(sg), VarType(d), VarType(c), VarType(dt), VarType(s), VarType(t)
    Out VarType(v), VarType(Null), VarType(o), VarType(CDec(1)), VarType(CVErr(5))
    Out TypeName(b), TypeName(i), TypeName(l), TypeName(sg), TypeName(d), TypeName(c), TypeName(dt), TypeName(s), TypeName(t)
    Out TypeName(v), TypeName(Null), TypeName(o), TypeName(CDec(1)), TypeName(CVErr(5)), TypeName(col)
    Dim la(2) As Long, sa() As String, va(1) As Variant, oa(1) As Collection
    Out VarType(la), VarType(sa), VarType(va), VarType(Array(1)), VarType(oa)
    Out TypeName(la), TypeName(sa), TypeName(va), TypeName(Array(1)), TypeName(oa)
    Out VarType(1), VarType(1&), VarType(1.5), VarType("x"), VarType(True), VarType(#1/1/2000#)
    Out VarType(Empty), vbEmpty, vbNull, vbInteger, vbLong, vbString, vbArray, vbVariant, vbObject
    Dim fs As String * 3
    Out TypeName(fs), VarType(fs), Len(fs)
End Sub
