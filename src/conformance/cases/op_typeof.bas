' TypeOf ... Is with a class, an implemented interface, Collection and Object variables.
Option Explicit

Sub Main()
    Dim sq As CSquare, sh As IShape, o As Object, c As Collection
    Set sq = New CSquare
    Set sh = sq
    Set o = sq
    Set c = New Collection
    Out TypeOf sq Is CSquare, TypeOf sq Is IShape, TypeOf sh Is CSquare, TypeOf o Is IShape
    Out TypeOf c Is Collection, TypeOf o Is Collection, TypeOf c Is Object
    Dim v As Variant
    Set v = c
    Out TypeOf v Is Collection, TypeOf v Is CSquare
    Out TypeName(sh), TypeName(o), TypeName(c)
    If Not TypeOf o Is Collection Then Out "Not TypeOf"
    Dim n As Object
    Out "TypeOf on Nothing raises 91:"
    Out TypeOf n Is CSquare
End Sub
