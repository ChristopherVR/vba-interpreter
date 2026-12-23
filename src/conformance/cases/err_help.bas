' Err.HelpFile and Err.HelpContext: Visual Basic's own for errors that name none, kept by Err.Raise.
Option Explicit

Sub Show(ByVal what As String)
    Out what, Err.Number, Mid(Err.HelpFile, InStrRev(Err.HelpFile, "\") + 1), Err.HelpContext
    Err.Clear
End Sub

Sub Main()
    Dim d As Double, o As Object, c As New Collection, a(1) As Long, i As Long
    On Error Resume Next
    Show "none"
    d = 1 / Val("0"): Show "division"
    o.Foo: Show "nothing"
    i = 5: a(i) = 1: Show "subscript"
    Set o = c: o.Foo: Show "member"
    d = c("k"): Show "key"
    Set o = CreateObject("No.Such"): Show "class"
    Error 11: Show "Error 11"
    Error 1000: Show "Error 1000"
    Err.Raise 1000: Show "1000"
    Err.Raise 1000, "src": Show "1000 source"
    Err.Raise 1000, , "d": Show "1000 description"
    Err.Raise 1000, , "d", "", 0: Show "1000 empty file"
    Err.Raise 1000, , , "f.chm": Show "1000 file"
    Err.Raise 1000, , , , 0: Show "1000 context 0"
    Err.Raise 5, , , "f.chm": Show "5 file"
    Err.Raise 5, , , , 7: Show "5 context"
    Err.Raise -5: Show "negative"
    Err.Raise -5, , "d": Show "negative description"
    Err.Raise vbObjectError + 5, , , "f.chm", 0: Show "vbObjectError"
    Err.Raise 0: Show "bad number"
    Err.HelpFile = "mine": Err.HelpContext = 3: d = 1 / Val("0"): Show "replaced by an error"
    d = 1 / Val("0"): Err.Raise 6: Show "kept from an error"
    Err.HelpFile = "mine": Err.Raise 6: Show "file kept"
    Err.HelpContext = 9: Err.Raise 6: Show "context kept"
    Err.HelpFile = "": Err.Raise 5: Show "empty file kept"
    Err.Number = 6: Show "number set"
End Sub
