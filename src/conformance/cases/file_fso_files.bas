' FileSystemObject folders and files: File and Folder objects, the Files and SubFolders
' collections, copying, moving and deleting, and their errors.
Option Explicit

Sub Touch(ByVal path As String, ByVal text As String)
    Open path For Output As #1
    Print #1, text;
    Close #1
End Sub

Sub Main()
    Dim fso As Object, fo As Object, f As Object, x As Object, names As String
    Set fso = CreateObject("Scripting.FileSystemObject")
    Set fo = fso.CreateFolder("data")
    Out TypeName(fo), fo.Name, fo.Files.Count, fo.SubFolders.Count, fo.Size
    Touch "data\b.txt", "bb"
    Touch "data\A.log", "a"
    Touch "data\c.txt", "ccc"
    fso.CreateFolder "data\inner"
    Touch "data\inner\deep.txt", "1234"
    Out fo.Files.Count, fo.SubFolders.Count, fo.Size, TypeName(fo.Files), TypeName(fo.SubFolders)
    For Each f In fo.Files
        names = names & f.Name & ":" & f.Size & ";"
    Next
    Out names
    For Each x In fo.SubFolders
        Out x.Name, x.Files.Count, x.ParentFolder.Name
    Next
    Set f = fso.GetFile("data\b.txt")
    Out TypeName(f), f.Name, f.Size, f.Attributes, f.ParentFolder.Name, fo.Files("C.TXT").Size
    Out Mid(f.Path, Len(CurDir) + 1), Mid(fo.Path, Len(CurDir) + 1)
    fso.CopyFile "data\*.txt", "data\inner\"
    Out fso.GetFolder("data\inner").Files.Count
    fso.CopyFile "data\b.txt", "copy.txt"
    fso.MoveFile "copy.txt", "data\moved.txt"
    Out fso.FileExists("copy.txt"), fso.FileExists("data\moved.txt")
    f.Copy "b2.txt"
    f.Move "data\inner\b3.txt"
    Out f.Name, Mid(f.Path, Len(CurDir) + 1), fso.FileExists("data\b.txt")
    fso.DeleteFile "data\inner\*.txt"
    Out fso.GetFolder("data\inner").Files.Count
    fso.CopyFolder "data", "data2"
    Out fso.GetFolder("data2").Files.Count, fso.FolderExists("data2\inner")
    fso.MoveFolder "data2", "data3"
    Out fso.FolderExists("data2"), fso.FolderExists("data3")
    fso.DeleteFolder "data3"
    Out fso.FolderExists("data3")
    Touch "ro.txt", "r"
    SetAttr "ro.txt", vbReadOnly
    On Error Resume Next
    fso.DeleteFile "ro.txt"
    Out "delete readonly", Err.Number, Err.Description
    Err.Clear
    fso.DeleteFile "ro.txt", True
    Out "force", Err.Number, fso.FileExists("ro.txt")
    Err.Clear
    fso.CreateFolder "data"
    Out "create existing", Err.Number, Err.Description
    Err.Clear
    fso.CreateFolder "nope\deeper"
    Out "create deep", Err.Number, Err.Description
    Err.Clear
    Set f = fso.GetFile("none.txt")
    Out "get missing file", Err.Number, Err.Description
    Err.Clear
    Set f = fso.GetFolder("none")
    Out "get missing folder", Err.Number, Err.Description
    Err.Clear
    fso.DeleteFile "none*.txt"
    Out "delete none", Err.Number, Err.Description
    Err.Clear
    fso.DeleteFolder "none"
    Out "delete missing folder", Err.Number, Err.Description
    Err.Clear
    fso.CopyFile "none.txt", "x.txt"
    Out "copy missing", Err.Number, Err.Description
    Err.Clear
    fso.CopyFile "b2.txt", "data\c.txt", False
    Out "copy onto existing", Err.Number, Err.Description
    Err.Clear
    fso.MoveFile "b2.txt", "data\c.txt"
    Out "move onto existing", Err.Number, Err.Description
    Err.Clear
    Out fo.Files("none.txt").Name
    Out "item missing", Err.Number, Err.Description
End Sub
