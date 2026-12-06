' A state-machine tokenizer for a small language: identifiers, numbers, strings with escapes, operators and comments.
Option Explicit

Private Enum TokState
    stStart
    stIdent
    stNumber
    stString
    stComment
End Enum

Private tokens As Collection

Private Sub Emit(ByVal kind As String, ByVal text As String)
    tokens.Add kind & ":" & text
End Sub

Sub Tokenize(ByVal src As String)
    Dim i As Long, ch As String, state As TokState, buf As String
    Set tokens = New Collection
    src = src & vbLf
    i = 1
    Do While i <= Len(src)
        ch = Mid$(src, i, 1)
        Select Case state
            Case stStart
                If ch Like "[A-Za-z_]" Then
                    state = stIdent: buf = ch
                ElseIf ch Like "#" Then
                    state = stNumber: buf = ch
                ElseIf ch = """" Then
                    state = stString: buf = ""
                ElseIf ch = "'" Then
                    state = stComment
                ElseIf ch = "<" Or ch = ">" Then
                    If Mid$(src, i + 1, 1) = "=" Then
                        Emit "op", ch & "=": i = i + 1
                    Else
                        Emit "op", ch
                    End If
                ElseIf InStr("+-*/=(),", ch) > 0 Then
                    Emit "op", ch
                ElseIf ch = vbLf Then
                    Emit "eol", ""
                ElseIf ch <> " " Then
                    Emit "bad", ch
                End If
            Case stIdent
                If ch Like "[A-Za-z0-9_]" Then
                    buf = buf & ch
                Else
                    If InStr(" if then else end dim ", " " & LCase$(buf) & " ") > 0 Then Emit "kw", LCase$(buf) Else Emit "id", buf
                    state = stStart
                    i = i - 1
                End If
            Case stNumber
                If ch Like "#" Or (ch = "." And InStr(buf, ".") = 0) Then
                    buf = buf & ch
                Else
                    Emit "num", buf
                    state = stStart
                    i = i - 1
                End If
            Case stString
                If ch = """" Then
                    If Mid$(src, i + 1, 1) = """" Then
                        buf = buf & """": i = i + 1
                    Else
                        Emit "str", buf
                        state = stStart
                    End If
                ElseIf ch = vbLf Then
                    Emit "error", "unterminated string"
                    state = stStart
                    i = i - 1
                Else
                    buf = buf & ch
                End If
            Case stComment
                If ch = vbLf Then
                    state = stStart
                    i = i - 1
                End If
        End Select
        i = i + 1
    Loop
End Sub

Sub Main()
    Dim t As Variant, s As String
    Tokenize "Dim x1 = 3.25 * (y_2 + 10) ' a comment"
    For Each t In tokens: s = s & t & " ": Next
    Out tokens.Count, Trim(s)
    s = ""
    Tokenize "If a<=b Then msg = ""say """"hi"""""" Else n=1.2.3 #"
    For Each t In tokens: s = s & t & " ": Next
    Out tokens.Count, Trim(s)
    s = ""
    Tokenize "x = ""open"
    For Each t In tokens: s = s & t & " ": Next
    Out tokens.Count, Trim(s)
End Sub
