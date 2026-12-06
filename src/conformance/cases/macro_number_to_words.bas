' Spelling out numbers in English words, including hundreds, thousands, millions, negatives and cents.
Option Explicit

Private Function Small(ByVal n As Long) As String
    Dim ones As Variant, tens As Variant
    ones = Array("", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", _
        "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen")
    tens = Array("", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety")
    If n >= 100 Then
        Small = ones(n \ 100) & " hundred"
        n = n Mod 100
        If n > 0 Then Small = Small & " and "
    End If
    If n >= 20 Then
        Small = Small & tens(n \ 10)
        If n Mod 10 > 0 Then Small = Small & "-" & ones(n Mod 10)
    ElseIf n > 0 Then
        Small = Small & ones(n)
    End If
End Function

Function ToWords(ByVal value As Currency) As String
    Dim n As Double, cents As Long, parts As String, scales As Variant, i As Long, chunk As Long
    If value < 0 Then ToWords = "minus " & ToWords(-value): Exit Function
    n = Int(value)
    cents = CLng((value - n) * 100)
    scales = Array("", " thousand", " million", " billion")
    If n = 0 Then parts = "zero"
    i = 0
    Do While n > 0
        chunk = CLng(n - Int(n / 1000) * 1000)
        If chunk > 0 Then
            If Len(parts) > 0 Then parts = " " & parts
            parts = Small(chunk) & scales(i) & parts
        End If
        n = Int(n / 1000)
        i = i + 1
    Loop
    ToWords = parts
    If cents > 0 Then ToWords = ToWords & " and " & cents & "/100"
End Function

Sub Main()
    Dim v As Variant
    For Each v In Array(0, 7, 13, 21, 40, 99, 100, 101, 342, 1000, 1001, 12345, 1000000, 2001000, -58, 1234567.89, 999999999)
        Out v, "=", ToWords(v)
    Next
End Sub
