' A recursive serializer that turns nested Collections, arrays and scalars into JSON-like text.
Option Explicit

Function Quote(ByVal s As String) As String
    s = Replace(s, "\", "\\")
    s = Replace(s, """", "\""")
    s = Replace(s, vbTab, "\t")
    Quote = """" & s & """"
End Function

Function Serialize(ByVal v As Variant, Optional ByVal depth As Long = 0) As String
    Dim parts As String, item As Variant, i As Long
    If depth > 20 Then Err.Raise vbObjectError + 9, "Serialize", "too deep"
    If IsObject(v) Then
        If v Is Nothing Then
            Serialize = "null"
        ElseIf TypeName(v) = "Collection" Then
            For Each item In v
                If Len(parts) > 0 Then parts = parts & ","
                parts = parts & Serialize(item, depth + 1)
            Next
            Serialize = "[" & parts & "]"
        Else
            Serialize = Quote("<" & TypeName(v) & ">")
        End If
    ElseIf IsArray(v) Then
        For i = LBound(v) To UBound(v)
            If i > LBound(v) Then parts = parts & ","
            parts = parts & Serialize(v(i), depth + 1)
        Next
        Serialize = "[" & parts & "]"
    Else
        Select Case VarType(v)
            Case vbEmpty, vbNull: Serialize = "null"
            Case vbBoolean: Serialize = LCase$(CStr(v))
            Case vbString: Serialize = Quote(v)
            Case vbDate: Serialize = Quote(Format$(v, "yyyy-mm-dd\Thh:nn:ss"))
            Case Else: Serialize = Replace(CStr(v), ",", ".")
        End Select
    End If
End Function

Sub Main()
    Dim root As New Collection, inner As New Collection
    inner.Add 1
    inner.Add Array("a", "b", Array(True, False))
    inner.Add Nothing
    root.Add "name"
    root.Add "with ""quotes"" and \ and" & vbTab & "tab"
    root.Add 3.25
    root.Add #3/15/2024 1:02:03 PM#
    root.Add inner
    root.Add Null
    root.Add New Collection
    root.Add Array()
    Out Serialize(root)
    Out Serialize(42), Serialize("x"), Serialize(Empty), Serialize(CCur(1.5)), Serialize(CDec("0.1"))
End Sub
