' Select Case with values, ranges, Is comparisons, lists, strings, Case Else and no match.
Option Explicit

Function Classify(ByVal v As Variant) As String
    Select Case v
        Case 0
            Classify = "zero"
        Case 1 To 5
            Classify = "small"
        Case 6, 8, 10
            Classify = "even six-ten"
        Case Is > 100
            Classify = "huge"
        Case Is < 0, 7
            Classify = "negative or seven"
        Case Else
            Classify = "other"
    End Select
End Function

Function Fruit(ByVal s As String) As String
    Fruit = "?"
    Select Case s
        Case "apple", "pear"
            Fruit = "pome"
        Case "b" To "d"
            Fruit = "b-d range"
        Case Is >= "x"
            Fruit = "late"
    End Select
End Function

Sub Main()
    Out Classify(0), Classify(3), Classify(5.5), Classify(8), Classify(101)
    Out Classify(-1), Classify(7), Classify(50), Classify(2.5)
    Out Fruit("apple"), Fruit("cherry"), Fruit("d"), Fruit("da"), Fruit("zebra"), Fruit("Apple")
    Dim n As Long
    n = 4
    Select Case True
        Case n > 10: Out "gt10"
        Case n > 3: Out "gt3"
        Case n > 1: Out "gt1 not reached"
    End Select
    Select Case n
        Case 1: Out "one"
    End Select
    Out "after no match"
End Sub
