' Hex and octal literals take the smallest fitting signed type; the & suffix forces Long.
Option Explicit

Sub Main()
    Out Show(&HFF), Show(&H7FFF), Show(&HFFFF), Show(&H8000), Show(&HFFFF&), Show(&H10000)
    Out Show(&O17), Show(&O177777), Show(&O177777&), Show(&HFFFFFFFF), Show(&H7FFFFFFF)
    Out Hex(255), Hex(-1), Hex(CInt(-1)), Hex(65535), Hex(CByte(10)), Oct(8), Oct(-1), Hex(0)
    Out Hex(&HFFFF), Hex(&HFFFF&), Hex(1.5), Hex(2.5), Oct(CInt(-8))
    Out Show(Hex$(255)), Show(Hex(Null))
    Out Show(1#), Show(1!), Show(1@), Show(1%), Show(1&), Show(100000), Show(32768), Show(2147483648#)
    Out Show(1.5), Show(1E+3), Show(1D+3)
End Sub
