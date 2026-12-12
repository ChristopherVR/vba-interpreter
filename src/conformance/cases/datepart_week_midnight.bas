' Native Excel rounds the serial to the calendar day before computing its week number.
Sub Main()
    Dim d As Date
    d = CDate(CDbl(DateSerial(2023, 12, 31)) + 0.999999999)
    Out DatePart("ww", d), DatePart("ww", d, vbMonday, vbFirstFourDays)
    d = CDate(CDbl(DateSerial(2024, 12, 30)) + 0.999999999)
    Out DatePart("ww", d, vbTuesday, vbFirstJan1)
    d = CDate(CDbl(DateSerial(1898, 12, 31)) - 0.999999999)
    Out DatePart("ww", d), DatePart("ww", d, vbMonday, vbFirstFullWeek)
    d = CDate(CDbl(DateSerial(2023, 12, 31)) + 0.99999)
    Out DatePart("ww", d), DatePart("ww", d, vbMonday, vbFirstFourDays)
End Sub
