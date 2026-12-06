' A string builder class that writes into a preallocated buffer with the Mid$ statement and doubles it when full.
Option Explicit

Sub Main()
    Dim sb As New CStringBuilder
    Dim i As Long
    For i = 1 To 200
        sb.Append CStr(i)
        If i < 200 Then sb.Append ","
    Next
    Out sb.Length, sb.Capacity, sb.Grows
    Out Left$(sb.ToString(), 30), Right$(sb.ToString(), 15)
    sb.Clear
    sb.Append "abc"
    sb.AppendLine "def"
    sb.Append "x"
    Out sb.Length, Replace(sb.ToString(), vbCrLf, "<crlf>"), sb.Capacity
    Dim big As New CStringBuilder
    For i = 1 To 300
        big.Append String$(10, Chr$(65 + i Mod 26))
    Next
    Out big.Length, Mid$(big.ToString(), 2991, 10), big.Grows
End Sub
