' Result types of arithmetic between mixed numeric types follow the wider operand.
Option Explicit

Sub Main()
    Out Show(CByte(1) + CByte(1)), Show(CByte(1) + CInt(1)), Show(CInt(1) + CLng(1)), Show(CLng(1) + CSng(1))
    Out Show(CSng(1) + CDbl(1)), Show(CLng(1) + CCur(1)), Show(CSng(1) + CCur(1)), Show(CDbl(1) + CCur(1))
    Out Show(CInt(1) * 1.5), Show(CLng(2) - CByte(1)), Show(-CByte(1)), Show(-CInt(1))
    Out Show(CDate(1) + CLng(1)), Show(CDate(1) - CDate(1)), Show(CDate(1) + CDate(1))
    Out Show("1" * "2"), Show("1.5" - 1), Show(True * CByte(3)), Show(CSng(1.5) * CLng(2))
    Out Show(CByte(200) + CByte(100)), Show(CInt(300) * CInt(200))
End Sub
