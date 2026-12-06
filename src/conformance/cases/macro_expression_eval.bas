' A recursive-descent evaluator for arithmetic expressions with precedence, unary minus and parentheses.
Option Explicit

Private src As String
Private pos As Long

Private Function Peek() As String
    Do While Mid$(src, pos, 1) = " "
        pos = pos + 1
    Loop
    Peek = Mid$(src, pos, 1)
End Function

Private Function ParseExpr() As Double
    Dim v As Double, op As String
    v = ParseTerm()
    Do
        op = Peek()
        If op = "+" Or op = "-" Then
            pos = pos + 1
            If op = "+" Then v = v + ParseTerm() Else v = v - ParseTerm()
        Else
            Exit Do
        End If
    Loop
    ParseExpr = v
End Function

Private Function ParseTerm() As Double
    Dim v As Double, op As String, d As Double
    v = ParseFactor()
    Do
        op = Peek()
        If op = "*" Or op = "/" Then
            pos = pos + 1
            d = ParseFactor()
            If op = "*" Then
                v = v * d
            Else
                If d = 0 Then Err.Raise vbObjectError + 100, "Eval", "division by zero at " & pos
                v = v / d
            End If
        Else
            Exit Do
        End If
    Loop
    ParseTerm = v
End Function

Private Function ParseFactor() As Double
    Dim c As String, start As Long
    c = Peek()
    If c = "-" Then
        pos = pos + 1
        ParseFactor = -ParseFactor()
    ElseIf c = "(" Then
        pos = pos + 1
        ParseFactor = ParseExpr()
        If Peek() <> ")" Then Err.Raise vbObjectError + 101, "Eval", "expected ) at " & pos
        pos = pos + 1
    ElseIf c Like "#" Or c = "." Then
        start = pos
        Do While Mid$(src, pos, 1) Like "#" Or Mid$(src, pos, 1) = "."
            pos = pos + 1
        Loop
        ParseFactor = Val(Mid$(src, start, pos - start))
        If Peek() = "^" Then
            pos = pos + 1
            ParseFactor = ParseFactor ^ ParseFactor()
        End If
    Else
        Err.Raise vbObjectError + 102, "Eval", "unexpected '" & c & "' at " & pos
    End If
End Function

Function Eval(ByVal expr As String) As String
    On Error GoTo bad
    src = expr: pos = 1
    Dim v As Double
    v = ParseExpr()
    If pos <= Len(src) Then Err.Raise vbObjectError + 103, "Eval", "trailing input at " & pos
    Eval = CStr(v)
    Exit Function
bad:
    Eval = "error: " & Err.Description
End Function

Sub Main()
    Dim e As Variant
    For Each e In Array("2*(3+4)", "1 + 2 * 3", "(1+2)*3", "-4 + 10 / 4", "2^3^2", "((2))", "7 / (3 - 3)", "2 * (3 + 4", "3 + x", "1.5 * 4 - .5", "10 - 2 - 3", "4 5")
        Out e, "=", Eval(e)
    Next
End Sub
