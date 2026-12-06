' Roman numerals both ways, with validation by round trip, and a sum computed from parsed numerals.
Option Explicit

Function ToRoman(ByVal n As Long) As String
    Dim values As Variant, symbols As Variant, i As Long
    If n <= 0 Or n >= 4000 Then Err.Raise 5, "ToRoman", "out of range: " & n
    values = Array(1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1)
    symbols = Array("M", "CM", "D", "CD", "C", "XC", "L", "XL", "X", "IX", "V", "IV", "I")
    For i = 0 To UBound(values)
        Do While n >= values(i)
            ToRoman = ToRoman & symbols(i)
            n = n - values(i)
        Loop
    Next
End Function

Function FromRoman(ByVal s As String) As Long
    Dim i As Long, v As Long, nextV As Long, total As Long
    s = UCase$(s)
    For i = 1 To Len(s)
        v = Digit(Mid$(s, i, 1))
        If i < Len(s) Then nextV = Digit(Mid$(s, i + 1, 1)) Else nextV = 0
        If v < nextV Then total = total - v Else total = total + v
    Next
    If ToRoman(total) <> s Then Err.Raise 5, "FromRoman", "not canonical: " & s
    FromRoman = total
End Function

Private Function Digit(ByVal ch As String) As Long
    Select Case ch
        Case "I": Digit = 1
        Case "V": Digit = 5
        Case "X": Digit = 10
        Case "L": Digit = 50
        Case "C": Digit = 100
        Case "D": Digit = 500
        Case "M": Digit = 1000
        Case Else: Err.Raise 5, "Digit", "bad digit " & ch
    End Select
End Function

Sub Main()
    Dim n As Variant, s As String
    For Each n In Array(1, 4, 9, 14, 40, 90, 400, 1994, 2024, 3999)
        s = s & n & "=" & ToRoman(n) & " "
    Next
    Out Trim(s)
    Dim r As Variant, total As Long
    For Each r In Array("XII", "mcmxc", "IIII", "IC", "XXIV", "ABC")
        On Error Resume Next
        n = FromRoman(r)
        If Err.Number <> 0 Then
            Out r, "->", "invalid:", Err.Description
            Err.Clear
        Else
            Out r, "->", n
            total = total + n
        End If
        On Error GoTo 0
    Next
    Out "sum of valid", total, ToRoman(total)
    On Error Resume Next
    Out ToRoman(0)
    Out "zero", Err.Number, Err.Source
End Sub
