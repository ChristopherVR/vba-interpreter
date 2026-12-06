' Recursion: factorial, Fibonacci, Ackermann (small) and mutual recursion.
Option Explicit

Function Fact(ByVal n As Long) As Double
    If n <= 1 Then
        Fact = 1
    Else
        Fact = n * Fact(n - 1)
    End If
End Function

Function Fib(ByVal n As Long) As Long
    If n < 2 Then Fib = n Else Fib = Fib(n - 1) + Fib(n - 2)
End Function

Function Ack(ByVal m As Long, ByVal n As Long) As Long
    If m = 0 Then
        Ack = n + 1
    ElseIf n = 0 Then
        Ack = Ack(m - 1, 1)
    Else
        Ack = Ack(m - 1, Ack(m, n - 1))
    End If
End Function

Function IsEven(ByVal n As Long) As Boolean
    If n = 0 Then IsEven = True Else IsEven = IsOdd(n - 1)
End Function

Function IsOdd(ByVal n As Long) As Boolean
    If n = 0 Then IsOdd = False Else IsOdd = IsEven(n - 1)
End Function

Function Gcd(ByVal a As Long, ByVal b As Long) As Long
    If b = 0 Then Gcd = a Else Gcd = Gcd(b, a Mod b)
End Function

Function Digits(ByVal n As Long) As String
    If n < 10 Then
        Digits = CStr(n)
    Else
        Digits = Digits(n \ 10) & "," & (n Mod 10)
    End If
End Function

Sub Main()
    Out Fact(0), Fact(5), Fact(10), Fact(20)
    Out Fib(1), Fib(10), Fib(20)
    Out Ack(1, 2), Ack(2, 3), Ack(2, 2)
    Out IsEven(10), IsOdd(7), IsEven(7)
    Out Gcd(1071, 462), Digits(90817)
End Sub
