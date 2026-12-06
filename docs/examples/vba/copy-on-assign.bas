Type Point
    X As Long
    Y As Long
End Type

Sub Main()
    Dim a(1 To 2) As Long, b() As Long
    a(1) = 10
    b = a            ' arrays are copied
    b(1) = 99
    Debug.Print a(1); b(1)

    Dim p As Point, q As Point
    p.X = 1
    q = p            ' records (UDTs) are copied
    q.X = 2
    Debug.Print p.X; q.X

    Dim c1 As New Collection, c2 As Collection
    Set c2 = c1      ' objects are shared
    c2.Add "x"
    Debug.Print c1.Count
End Sub
