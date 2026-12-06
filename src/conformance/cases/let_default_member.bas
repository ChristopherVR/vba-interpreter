' Let of an object reads its default member once: into a Variant, a typed variable, an object
' variable, array elements, UDT fields, properties, fields and function results; Collection,
' Dictionary, a class without a default member and Nothing raise errors.
Option Explicit

Private Type TRec
    V As Variant
    S As String
    O As CLeaf
End Type

Private mWrap As CWrap

Private Function AsVariant() As Variant
    AsVariant = mWrap
End Function

Private Function AsString() As String
    AsString = mWrap
End Function

Sub Main()
    Dim leaf As CLeaf, w As CWrap, w2 As CWrap
    Set leaf = New CLeaf
    leaf.Name = "a"
    leaf.Value = 42
    Set w = New CWrap
    Set w.Inner = leaf
    Set w2 = New CWrap
    Set w2.Inner = w
    Set mWrap = w

    Dim v As Variant
    v = leaf
    Out "variant leaf", Show(v)
    v = w
    Out "variant one level", Show(v), IsObject(v)
    v = w2
    Out "variant two levels", Show(v), IsObject(v)
    Dim ow As Object
    Set ow = w2
    v = ow
    Out "late bound two levels", Show(v)
    Dim vw As Variant
    Set vw = w
    v = vw
    Out "variant holding object", Show(v)

    Dim s As String, n As Long
    s = w
    Out "string one level", s
    s = w2
    Out "string two levels", s
    n = w2
    Out "long two levels", n

    Dim t As CLeaf, o As Object
    Set t = New CLeaf
    t.Name = "t"
    t = w
    Out "typed object", Show(t.Value)
    Set o = New CLeaf
    o.Name = "o"
    o = w2
    Out "object two levels", Show(o.Value)

    Dim a(1) As Variant, sa(1) As String, va As Variant
    a(0) = w
    a(1) = w2
    Out "array variant", Show(a(0)), Show(a(1))
    sa(0) = w2
    Out "array string", sa(0)
    va = Array(0, 0)
    va(0) = w2
    Out "variant array", Show(va(0))

    Dim r As TRec
    r.V = w2
    Out "udt variant", Show(r.V)
    r.S = w2
    Out "udt string", r.S

    Dim h As CHolder
    Set h = New CHolder
    h.Slot = w
    Out "property let", h.Kind
    h.Slot = w2
    Out "property let two levels", h.Kind
    h.Field = w2
    Out "field variant", Show(h.Field)
    h.Text = w2
    Out "field string", h.Text

    Out "function variant", Show(AsVariant())
    Out "function string", AsString()

    Dim dk As Object
    Set dk = CreateObject("Scripting.Dictionary")
    dk("k") = w
    Out "dictionary item", TypeName(dk("k"))
    Dim oh As Object
    Set oh = h
    oh.Field = w
    Out "late bound field", Show(oh.Field)
    Set h.Obj = New CLeaf
    h.Obj.Name = "field"
    h.Obj = w
    Out "object field", Show(h.Obj.Value)
    Set r.O = New CLeaf
    r.O.Name = "udt"
    r.O = 3
    Out "udt object field", Show(r.O.Value)
    Dim la(1) As CLeaf
    Set la(0) = New CLeaf
    la(0).Name = "element"
    la(0) = w
    Out "object array element", Show(la(0).Value)

    On Error Resume Next
    Dim c As Object
    Set c = New Collection
    c.Add 1
    v = Empty
    v = c
    Out "collection", Err.Number, Show(v)
    Err.Clear
    s = "x"
    s = c
    Out "collection string", Err.Number, s
    Err.Clear
    Dim d As Object
    Set d = CreateObject("Scripting.Dictionary")
    d.Add "k", 1
    v = Empty
    v = d
    Out "dictionary", Err.Number, Show(v)
    Err.Clear
    Dim p As CPlain
    Set p = New CPlain
    v = Empty
    v = p
    Out "no default member", Err.Number, Show(v)
    Err.Clear
    Dim nl As CLeaf
    v = Empty
    v = nl
    Out "nothing", Err.Number, Show(v)
    Err.Clear
    Dim wn As CWrap
    Set wn = New CWrap
    v = Empty
    v = wn
    Out "default returns nothing", Err.Number, Show(v)
    Err.Clear
    s = "x"
    s = wn
    Out "string default returns nothing", Err.Number, s
    Err.Clear
    Dim wc As CWrap
    Set wc = New CWrap
    Set wc.Inner = c
    v = Empty
    v = wc
    Out "default returns collection", Err.Number, Show(v)
    Err.Clear
    s = "x"
    s = wc
    Out "string default returns collection", Err.Number, s
    Err.Clear
    Dim oc As Object
    Set oc = c
    oc = 5
    Out "let to collection", Err.Number
    Err.Clear
    d = 7
    Out "let to dictionary", Err.Number
    Err.Clear
    Dim op As Object
    Set op = p
    op = 5
    Out "let to no default member", Err.Number
    Err.Clear
    nl = 5
    Out "let to nothing", Err.Number
    Err.Clear
    Set ow = w
    ow = 9
    Out "let through a default returning an object", Err.Number, Show(leaf.Value)
    Err.Clear
End Sub
