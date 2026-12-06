' FileSystemObject members a program assigns: File.Name and Folder.Name rename in place,
' File.Attributes and Folder.Attributes set the flags that can be set; and GetAbsolutePathName
' stops at the drive's root however many ".." a path climbs.
Option Explicit

Sub Touch(ByVal path As String, ByVal text As String)
    Open path For Output As #1
    Print #1, text;
    Close #1
End Sub

Sub Main()
    Dim fso As Object, f As Object, fo As Object, i As Long, up As String
    Set fso = CreateObject("Scripting.FileSystemObject")
    Touch "a.txt", "aa"
    Touch "taken.txt", "t"
    MkDir "dir1"
    Set f = fso.GetFile("a.txt")
    f.Name = "b.txt"
    Out f.Name, fso.FileExists("a.txt"), fso.FileExists("b.txt"), Mid(f.Path, Len(CurDir) + 1)
    On Error Resume Next
    f.Name = "B.TXT": Out "case", Err.Number, f.Name: Err.Clear
    f.Name = "taken.txt": Out "taken", Err.Number: Err.Clear
    f.Name = "": Out "empty", Err.Number: Err.Clear
    f.Name = "dir1\c.txt": Out "with folder", Err.Number, fso.FileExists("dir1\c.txt"): Err.Clear
    f.Name = "bad<name": Out "bad", Err.Number: Err.Clear
    On Error GoTo 0
    Out f.Name, f.Attributes
    f.Attributes = 1
    Out f.Attributes, GetAttr(f.Path)
    f.Attributes = 3
    Out f.Attributes
    f.Attributes = 0
    Out f.Attributes
    f.Attributes = 32 + 16 + 8
    Out f.Attributes
    Set fo = fso.GetFolder("dir1")
    fo.Name = "dir2"
    Out fo.Name, fso.FolderExists("dir1"), fso.FolderExists("dir2")
    Out fo.Attributes
    fo.Attributes = 2
    Out fo.Attributes, GetAttr("dir2")
    fo.Attributes = 0
    Out fo.Attributes
    On Error Resume Next
    fo.Name = "taken.txt": Out "folder taken", Err.Number: Err.Clear
    On Error GoTo 0
    For i = 1 To 40
        up = up & "..\"
    Next
    Out fso.GetAbsolutePathName(up & "x.txt"), fso.GetAbsolutePathName("C:\..\..\y"), fso.GetAbsolutePathName("\..\z\..\w")
End Sub
