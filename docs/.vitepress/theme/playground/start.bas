' Edit this module, pick a macro and press Run.
' Range and Cells write to the sheet on the right.

Sub Squares()
    Dim i As Long, total As Long
    Range("A1") = "n": Range("B1") = "n squared"
    For i = 1 To 5
        Cells(i + 1, 1) = i
        Cells(i + 1, 2) = i * i
        total = total + i * i
    Next i
    Range("B7") = total
    Debug.Print "Sum of squares:"; total
End Sub

Sub Greet()
    Dim name As String
    name = InputBox("What is your name?", "Greet", "World")
    If name = "" Then Exit Sub
    If MsgBox("Say hello to " & name & "?", vbYesNo + vbQuestion) = vbYes Then
        Debug.Print "Hello, " & name & "!"
    End If
End Sub

Sub Forever()
    ' A runaway loop: the step limit stops it.
    Do
    Loop
End Sub
