' Parsing CSV lines with quoted fields, doubled quotes and embedded commas, then summing a column.
Option Explicit

Function ParseCsvLine(ByVal line As String) As Variant
    Dim fields() As String, n As Long, i As Long, ch As String, cur As String, inQuotes As Boolean
    ReDim fields(0)
    i = 1
    Do While i <= Len(line)
        ch = Mid$(line, i, 1)
        If inQuotes Then
            If ch = """" Then
                If Mid$(line, i + 1, 1) = """" Then
                    cur = cur & """"
                    i = i + 1
                Else
                    inQuotes = False
                End If
            Else
                cur = cur & ch
            End If
        Else
            Select Case ch
                Case """"
                    inQuotes = True
                Case ","
                    fields(n) = cur
                    cur = ""
                    n = n + 1
                    ReDim Preserve fields(n)
                Case Else
                    cur = cur & ch
            End Select
        End If
        i = i + 1
    Loop
    fields(n) = cur
    ParseCsvLine = fields
End Function

Sub Main()
    Dim lines As Variant, rec As Variant, i As Long, j As Long, total As Double, s As String
    lines = Array( _
        "name,city,amount", _
        "Ann,""New York, NY"",12.50", _
        """Bob """"the builder"""""",Paris,7", _
        "Cy,,0.25", _
        """"",""x,y,z"",100")
    For i = 0 To UBound(lines)
        rec = ParseCsvLine(lines(i))
        s = (UBound(rec) + 1) & " fields:"
        For j = 0 To UBound(rec)
            s = s & " <" & rec(j) & ">"
        Next
        Out s
        If i > 0 Then total = total + Val(rec(2))
    Next
    Out "total amount", total
End Sub
