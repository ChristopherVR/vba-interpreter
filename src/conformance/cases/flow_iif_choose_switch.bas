' IIf evaluates both branches; Choose and Switch return Null when nothing applies.
Option Explicit
Private log As String

Function Note(ByVal tag As String, ByVal v As Variant) As Variant
    log = log & tag
    Note = v
End Function

Sub Main()
    Out IIf(True, Note("t", 1), Note("f", 2)), log
    log = ""
    Out IIf(False, Note("t", 1), Note("f", 2)), log
    Out Show(IIf(1 > 0, 1, "one")), Show(IIf(Null, "yes", "no"))
    Out Choose(2, "a", "b", "c"), Show(Choose(4, "a", "b")), Show(Choose(0, "a")), Choose(2.6, "x", "y", "z"), Choose(1.5, "p", "q")
    log = ""
    Out Choose(1, Note("1", "one"), Note("2", "two")), log
    Out Switch(1 > 2, "a", 2 > 1, "b", True, "c"), Show(Switch(False, 1)), Switch(Null, "n", True, "t")
    On Error Resume Next
    Dim r As Variant
    r = IIf(True, 1, 1 / 0)
    Out "IIf evaluates the unused branch", Err.Number
    Err.Clear
    r = Switch(True, 1, 2)
    Out "Switch odd argument count", Err.Number
End Sub
