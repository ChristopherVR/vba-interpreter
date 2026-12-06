' Arrays are always passed by reference; objects passed ByVal still share the instance.
Option Explicit

Sub Fill(a() As Long)
    Dim i As Long
    For i = LBound(a) To UBound(a)
        a(i) = i * i
    Next
End Sub

Sub Grow(a() As Long)
    ReDim Preserve a(UBound(a) + 2)
End Sub

Sub AddTo(ByVal c As Collection)
    c.Add "added"
    Set c = New Collection
    c.Add "lost"
End Sub

Sub Replace1(ByRef c As Collection)
    Set c = New Collection
    c.Add "fresh"
End Sub

Sub ChangeVariant(ByVal v As Variant)
    v(0) = "changed"
End Sub

Sub Main()
    Dim a() As Long
    ReDim a(3)
    Fill a
    Out a
    Grow a
    Out UBound(a), a(3)
    Dim c As New Collection
    c.Add "first"
    AddTo c
    Out c.Count, c(c.Count)
    Replace1 c
    Out c.Count, c(1)
    Dim v As Variant
    v = Array("orig", 2)
    ChangeVariant v
    Out "ByVal Variant array copied", v(0)
End Sub
