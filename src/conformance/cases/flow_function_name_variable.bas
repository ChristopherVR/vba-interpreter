' Inside a Function its name is a local variable holding the return value; F(args) recurses.
Option Explicit

Function Counter(ByVal n As Long) As Long
    Dim i As Long
    For i = 1 To n
        Counter = Counter + i
    Next
    Counter = Counter * 2
End Function

Function Build() As String
    Build = "a"
    Build = Build & "b"
    If Len(Build) = 2 Then Build = Build & "c"
End Function

Function Arr() As Variant
    Dim t As Variant
    Arr = Array(1, 2, 3)
    t = Arr
    t(1) = 20
    Arr = t
End Function

Function Bits(ByVal n As Long) As String
    Do
        Bits = (n Mod 2) & Bits
        n = n \ 2
    Loop While n > 0
End Function

Function Total(ByVal n As Long) As Long
    If n = 0 Then Exit Function
    Total = n + Total(n - 1)
End Function

Sub Main()
    Out Counter(4), Build(), Total(10)
    Out Arr(), Bits(10), Bits(0), Bits(255)
End Sub
