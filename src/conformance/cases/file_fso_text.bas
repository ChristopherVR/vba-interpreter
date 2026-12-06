' TextStream: writing lines, reading them back by line and by character, Line and Column, the
' end of the stream, appending, Unicode files and the errors of misuse.
Option Explicit

Function Dump(ByVal path As String) As String
    Dim f As Integer, s As String, i As Long, r As String
    f = FreeFile
    Open path For Binary Access Read As #f
    s = Input(LOF(f), #f)
    Close #f
    For i = 1 To Len(s)
        r = r & Right("0" & Hex(Asc(Mid(s, i, 1))), 2)
    Next
    Dump = r
End Function

Sub Main()
    Dim fso As Object, ts As Object
    Set fso = CreateObject("Scripting.FileSystemObject")
    Set ts = fso.CreateTextFile("t.txt")
    Out TypeName(ts), ts.Line, ts.Column
    ts.WriteLine "first"
    ts.Write "sec"
    Out ts.Line, ts.Column
    ts.Write "ond" & vbCrLf & "third"
    ts.WriteBlankLines 2
    ts.WriteLine
    ts.Write "last"
    Out ts.Line, ts.Column
    ts.Close
    Out Dump("t.txt")
    Set ts = fso.OpenTextFile("t.txt")
    Out ts.ReadLine, ts.Line, ts.Column, ts.AtEndOfLine
    Out ts.Read(3), ts.Column, ts.AtEndOfLine
    ts.Skip 3
    Out ts.AtEndOfLine, ts.Column
    ts.SkipLine
    Out ts.ReadLine, ts.Line
    Out "[" & Replace(ts.ReadAll, vbCrLf, "|") & "]", ts.AtEndOfStream, ts.Line, ts.Column
    On Error Resume Next
    Out ts.ReadLine
    Out "past end", Err.Number, Err.Description
    Err.Clear
    ts.Write "x"
    Out "write on read", Err.Number, Err.Description
    Err.Clear
    ts.Close
    Out ts.ReadLine
    Out "after close", Err.Number, Err.Description
    Err.Clear
    On Error GoTo 0
    Set ts = fso.OpenTextFile("t.txt", 8)
    ts.Write "+more"
    ts.Close
    Out fso.GetFile("t.txt").Size
    Set ts = fso.OpenTextFile("new.txt", 2, True)
    ts.Write "n"
    ts.Close
    Out Dump("new.txt")
    Set ts = fso.CreateTextFile("u.txt", True, True)
    ts.Write "A" & ChrW(&H3A9)
    ts.Close
    Out Dump("u.txt")
    Set ts = fso.OpenTextFile("u.txt", 1, False, -1)
    Out AscW(Mid(ts.ReadAll, 2, 1))
    ts.Close
    On Error Resume Next
    Set ts = fso.CreateTextFile("t.txt", False)
    Out "create existing", Err.Number, Err.Description
    Err.Clear
    Set ts = fso.OpenTextFile("none.txt")
    Out "open missing", Err.Number, Err.Description
    Err.Clear
    Set ts = fso.OpenTextFile("none.txt", 8)
    Out "append missing", Err.Number, Err.Description
    Err.Clear
    Set ts = fso.OpenTextFile("t.txt", 3)
    Out "bad mode", Err.Number, Err.Description
    Err.Clear
    Set ts = fso.OpenTextFile("empty.txt", 2, True)
    ts.Close
    Set ts = fso.OpenTextFile("empty.txt")
    Out "empty", ts.AtEndOfStream, "[" & ts.ReadAll & "]", Err.Number
End Sub
