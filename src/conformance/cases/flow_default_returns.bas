' A Function that never assigns its result returns its type's default value.
Option Explicit

Function RL() As Long: End Function
Function RS() As String: End Function
Function RB() As Boolean: End Function
Function RD() As Date: End Function
Function RV(): End Function
Function RO() As Object: End Function
Function RC() As Collection: End Function
Function RA() As Long(): End Function

Sub Main()
    Out Show(RL()), Show(RS()), Show(RB()), Show(RD()), Show(RV())
    Out RO() Is Nothing, RC() Is Nothing, TypeName(RO())
    Dim a() As Long
    a = RA()
    Out "empty array", ArrayRank(a), IsArray(RA())
End Sub
