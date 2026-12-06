Attribute VB_Name = "Harness"
Option Explicit

' The conformance harness: every case writes its output through Out, which formats each value
' with Fmt and hands the line to HarnessSink. HarnessSink is supplied per executor: Excel's capture
' script writes lines to a worksheet (they survive End), the TypeScript runner to a host object.
' This module runs unchanged in Excel and in both executors.

' Writes one output line: the items formatted with Fmt and separated by one space.
Public Sub Out(ParamArray items() As Variant)
    Dim s As String, i As Long
    For i = 0 To UBound(items)
        If i > 0 Then s = s & " "
        s = s & Fmt(items(i))
    Next
    HarnessSink s
End Sub

' A value as text: CStr for simple values, Empty/Null/Nothing by name, <TypeName> for an object,
' [a,b,c] for a one-dimensional array.
Public Function Fmt(ByRef v As Variant) As String
    If IsObject(v) Then
        If v Is Nothing Then
            Fmt = "Nothing"
        Else
            Fmt = "<" & TypeName(v) & ">"
        End If
    ElseIf IsArray(v) Then
        Fmt = FmtArray(v)
    ElseIf IsNull(v) Then
        Fmt = "Null"
    ElseIf IsEmpty(v) Then
        Fmt = "Empty"
    Else
        Fmt = CStr(v)
    End If
End Function

' TypeName and value: "Long:42", "String:abc", "Variant():[1,2]".
Public Function Show(ByRef v As Variant) As String
    Show = TypeName(v) & ":" & Fmt(v)
End Function

Private Function FmtArray(ByRef v As Variant) As String
    Dim r As Long, i As Long, s As String
    r = ArrayRank(v)
    If r = 0 Then
        FmtArray = "[]"
    ElseIf r > 1 Then
        FmtArray = "[rank " & r & "]"
    Else
        s = "["
        For i = LBound(v) To UBound(v)
            If i > LBound(v) Then s = s & ","
            s = s & Fmt(v(i))
        Next
        FmtArray = s & "]"
    End If
End Function

' The number of dimensions of an array (0 when it has none allocated).
Public Function ArrayRank(ByRef v As Variant) As Long
    Dim n As Long, x As Long
    On Error GoTo Done
    Do While n < 60
        x = LBound(v, n + 1)
        n = n + 1
    Loop
Done:
    ArrayRank = n
End Function
