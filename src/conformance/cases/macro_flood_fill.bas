' Flood fill on a 2-D character grid with an explicit stack, counting regions and their sizes.
Option Explicit

Private grid() As String
Private rows As Long, cols As Long

Private Sub LoadGrid(lines As Variant)
    Dim r As Long, c As Long
    rows = UBound(lines) + 1
    cols = Len(lines(0))
    ReDim grid(1 To rows, 1 To cols)
    For r = 1 To rows
        For c = 1 To cols
            grid(r, c) = Mid$(lines(r - 1), c, 1)
        Next
    Next
End Sub

Private Function Fill(ByVal r0 As Long, ByVal c0 As Long, ByVal target As String, ByVal mark As String) As Long
    Dim stackR() As Long, stackC() As Long, top As Long, r As Long, c As Long
    ReDim stackR(1 To rows * cols * 4)
    ReDim stackC(1 To rows * cols * 4)
    top = 1: stackR(1) = r0: stackC(1) = c0
    Do While top > 0
        r = stackR(top): c = stackC(top): top = top - 1
        If r >= 1 And r <= rows And c >= 1 And c <= cols Then
            If grid(r, c) = target Then
                grid(r, c) = mark
                Fill = Fill + 1
                top = top + 1: stackR(top) = r + 1: stackC(top) = c
                top = top + 1: stackR(top) = r - 1: stackC(top) = c
                top = top + 1: stackR(top) = r: stackC(top) = c + 1
                top = top + 1: stackR(top) = r: stackC(top) = c - 1
            End If
        End If
    Loop
End Function

Private Sub Dump()
    Dim r As Long, c As Long, s As String
    For r = 1 To rows
        s = ""
        For c = 1 To cols
            s = s & grid(r, c)
        Next
        Out s
    Next
End Sub

Sub Main()
    LoadGrid Array("..##....", ".###..#.", "....###.", "##......", "#..#.##.")
    Dim r As Long, c As Long, regions As Long, sizes As String, n As Long
    For r = 1 To rows
        For c = 1 To cols
            If grid(r, c) = "#" Then
                regions = regions + 1
                n = Fill(r, c, "#", Chr$(Asc("A") + regions - 1))
                sizes = sizes & n & " "
            End If
        Next
    Next
    Out "regions", regions, "sizes", Trim(sizes)
    Dump
    Out "background filled", Fill(1, 1, ".", " ")
End Sub
