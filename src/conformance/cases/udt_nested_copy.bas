' UDTs: nested types, arrays inside, fixed-length strings, copy on assignment and ByRef parameters.
Option Explicit

Private Type TAddress
    Street As String
    Zip As String * 5
End Type

Private Type TCustomer
    Id As Long
    Name As String
    Home As TAddress
    Scores(2) As Integer
    Notes() As String
End Type

Sub Rename(c As TCustomer, ByVal n As String)
    c.Name = n
    c.Home.Street = UCase(c.Home.Street)
End Sub

Function Describe(c As TCustomer) As String
    Describe = c.Id & " " & c.Name & " @ " & c.Home.Street & " [" & c.Home.Zip & "]"
End Function

Sub Main()
    Dim a As TCustomer, b As TCustomer
    a.Id = 1
    a.Name = "Ann"
    a.Home.Street = "main st"
    a.Home.Zip = "123"
    a.Scores(1) = 90
    ReDim a.Notes(1)
    a.Notes(0) = "vip"
    b = a
    b.Name = "Bea"
    b.Home.Zip = "9876543"
    b.Scores(1) = 10
    b.Notes(0) = "new"
    Out Describe(a), a.Scores(1), a.Notes(0)
    Out Describe(b), b.Scores(1), b.Notes(0)
    Rename a, "Annie"
    Out Describe(a)
    With b.Home
        .Street = "side rd"
        Out .Street, Len(.Zip)
    End With
    Dim empty1 As TCustomer
    Out "[" & empty1.Name & "]", empty1.Id, Asc(empty1.Home.Zip), Len(empty1.Home.Zip), empty1.Home.Zip = String(5, vbNullChar)
End Sub
