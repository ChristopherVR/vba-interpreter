' FileLen, GetAttr, SetAttr, FileCopy, Name ... As, Kill, MkDir and RmDir, and their errors.
Option Explicit

Sub Touch(ByVal path As String, ByVal text As String)
    Open path For Output As #1
    Print #1, text;
    Close #1
End Sub

Sub Try(ByVal what As String)
    On Error Resume Next
    Select Case what
        Case "len missing": Out FileLen("none.txt")
        Case "attr missing": Out GetAttr("none.txt")
        Case "copy missing": FileCopy "none.txt", "x.txt"
        Case "copy onto open": Open "x.txt" For Output As #1: FileCopy "a.txt", "x.txt"
        Case "copy open": Open "a.txt" For Input As #1: FileCopy "a.txt", "y.txt"
        Case "name missing": Name "none.txt" As "z.txt"
        Case "name onto existing": Name "a.txt" As "b.txt"
        Case "name open": Open "a.txt" For Input As #1: Name "a.txt" As "q.txt"
        Case "kill missing": Kill "none.txt"
        Case "kill open": Open "a.txt" For Input As #1: Kill "a.txt"
        Case "kill readonly": Kill "ro.txt"
        Case "kill folder": Kill "dir"
        Case "mkdir existing": MkDir "dir"
        Case "mkdir deep": MkDir "nope\deeper"
        Case "rmdir missing": RmDir "nope"
        Case "rmdir full": RmDir "dir"
        Case "rmdir file": RmDir "a.txt"
        Case "open folder": Open "dir" For Input As #1
        Case "open missing folder": Open "nope\a.txt" For Output As #1
        Case "write readonly": Open "ro.txt" For Output As #1
        Case "append readonly": Open "ro.txt" For Append As #1
        Case "read readonly": Open "ro.txt" For Input As #1
    End Select
    Out what, Err.Number, Err.Description
    Close
End Sub

Sub Main()
    Touch "a.txt", "hello"
    Touch "b.txt", "bb"
    Out FileLen("a.txt"), GetAttr("a.txt"), FileLen("b.txt")
    MkDir "dir"
    Touch "dir\in.txt", "in"
    Out GetAttr("dir"), FileLen("dir\in.txt")
    FileCopy "a.txt", "dir\copy.txt"
    Out FileLen("dir\copy.txt"), FileLen("a.txt")
    FileCopy "b.txt", "dir\copy.txt"
    Out FileLen("dir\copy.txt")
    Name "dir\copy.txt" As "moved.txt"
    Out FileLen("moved.txt"), "[" & Dir("dir\copy.txt") & "]"
    Name "moved.txt" As "MOVED2.TXT"
    Out Dir("moved2.txt")
    MkDir "empty"
    Name "empty" As "renamed"
    Out Dir("renamed", vbDirectory)
    RmDir "renamed"
    Out "[" & Dir("renamed", vbDirectory) & "]"
    Touch "ro.txt", "r"
    SetAttr "ro.txt", vbReadOnly
    Out GetAttr("ro.txt")
    Dim w As Variant
    For Each w In Array("len missing", "attr missing", "copy missing", "copy onto open", "copy open", _
            "name missing", "name onto existing", "name open", "kill missing", "kill open", _
            "kill readonly", "kill folder", "mkdir existing", "mkdir deep", "rmdir missing", _
            "rmdir full", "rmdir file", "open folder", "open missing folder", "write readonly", _
            "append readonly", "read readonly")
        Try w
    Next
    SetAttr "ro.txt", vbNormal
    Out GetAttr("ro.txt")
    Kill "ro.txt"
    Touch "k1.tmp", "": Touch "k2.tmp", ""
    Kill "*.tmp"
    Out "[" & Dir("*.tmp") & "]"
End Sub
