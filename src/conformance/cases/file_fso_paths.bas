' Scripting.FileSystemObject's path functions, which only look at the text, and FileExists and
' FolderExists.
Option Explicit

Sub Main()
    Dim fso As Object, p As Variant
    Set fso = CreateObject("Scripting.FileSystemObject")
    Out TypeName(fso)
    For Each p In Array("C:\a\b.txt", "C:\a\b.tar.gz", "a\b", "a\b\", "C:\", "C:", "b.txt", ".hidden", "noext.", "\\srv\share\x.doc", "", "a/b/c.txt", "C:\a\..\b.txt")
        Out "[" & p & "]", "[" & fso.GetFileName(p) & "]", "[" & fso.GetBaseName(p) & "]", "[" & fso.GetExtensionName(p) & "]", "[" & fso.GetParentFolderName(p) & "]", "[" & fso.GetDriveName(p) & "]"
    Next
    Out fso.BuildPath("a", "b"), fso.BuildPath("a\", "b"), fso.BuildPath("a", "\b"), fso.BuildPath("", "b"), fso.BuildPath("a\", "\b")
    Dim t As String
    t = fso.GetTempName
    Out Len(t), t Like "rad*.tmp"
    MkDir "sub"
    Open "f.txt" For Output As #1: Close #1
    Out fso.FileExists("f.txt"), fso.FileExists("F.TXT"), fso.FileExists("sub"), fso.FileExists("none.txt"), fso.FileExists("bad<name")
    Out fso.FolderExists("sub"), fso.FolderExists("f.txt"), fso.FolderExists("none"), fso.FolderExists("sub\")
    Out Mid(fso.GetAbsolutePathName("x\y.txt"), Len(CurDir) + 1), Mid(fso.GetAbsolutePathName("sub\..\z"), Len(CurDir) + 1)
End Sub
