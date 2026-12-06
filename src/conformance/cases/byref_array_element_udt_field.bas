' Array elements, UDT fields and object properties passed ByRef.
Option Explicit

Private Type TPair
    A As Long
    B As String
End Type

Sub Inc(n As Long)
    n = n + 100
End Sub

Sub Append(s As String)
    s = s & "+"
End Sub

Sub Main()
    Dim arr(2) As Long
    arr(1) = 5
    Inc arr(1)
    Out "array element", arr(1)
    Dim p As TPair
    p.A = 1: p.B = "b"
    Inc p.A
    Append p.B
    Out "udt fields", p.A, p.B
    Dim ps(1) As TPair
    Inc ps(1).A
    Out "udt in array", ps(1).A
    Dim v As Variant
    v = Array(1, 2, 3)
    Dim i As Long
    For i = 0 To 2
        BumpV v(i)
    Next
    Out "variant array elements", v
    Dim c As New CBox
    c.Value = 1
    Inc c.Value
    Out "property passed ByRef is a copy", c.Value
    Inc c.Field
    Out "public field of a class is passed as a copy too", c.Field
End Sub

Sub BumpV(x As Variant)
    x = x * 10
End Sub
