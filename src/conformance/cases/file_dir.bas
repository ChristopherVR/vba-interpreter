' Dir: patterns, the next match with Dir(), folders with vbDirectory (and . and ..), no match,
' and Dir() after the last match.
Option Explicit

Sub Touch(ByVal path As String)
    Open path For Output As #1
    Close #1
End Sub

Function All(ByVal pattern As String, Optional ByVal attrs As Long = 0) As String
    Dim f As String, r As String
    f = Dir(pattern, attrs)
    Do While f <> ""
        r = r & f & ";"
        f = Dir()
    Loop
    All = r
End Function

Sub Main()
    Touch "b.txt": Touch "A.txt": Touch "c.log": Touch "a2.TXT": Touch "noext"
    MkDir "sub"
    Touch "sub\inner.txt"
    Out All("*.txt")
    Out All("*")
    Out All("*.*")
    Out All("?.txt")
    Out All("*", vbDirectory)
    Out All("sub\*")
    Out All("sub\*", vbDirectory)
    Out "[" & Dir("missing.*") & "]"
    Out Dir("B.TXT"), Dir("sub", vbDirectory), "[" & Dir("sub") & "]"
    Out "[" & Dir("sub\") & "]"
    On Error Resume Next
    Dim x As String
    x = Dir()
    Out Err.Number, Err.Description
End Sub
