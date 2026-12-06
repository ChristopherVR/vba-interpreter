' Binary string comparison orders by character code, including ChrW characters, digits and punctuation.
Option Explicit

Sub Main()
    Out "a" < "b", "B" < "a", "a" < "aa", "" < " ", "10" < "9", "abc" < "abd"
    Out "~" > "z", "_" < "a", "Z" < "[", "0" < "A"
    Out ChrW(233) > "z", ChrW(233) > "e", ChrW(256) > ChrW(255), StrComp(ChrW(8364), "E")
    Out UCase(ChrW(233)) = ChrW(201), LCase(ChrW(201)) = ChrW(233)
    Out StrComp(ChrW(233), ChrW(201), vbTextCompare), StrComp("e", ChrW(233), vbTextCompare)
    Out "abc" = "abc ", Len("abc "), "A" = Chr(65)
End Sub
