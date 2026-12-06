' Format of dates and times with custom patterns and named date formats.
Option Explicit

Sub Main()
    Dim d As Date
    d = #3/5/2024 2:07:09 PM#
    Out Format(d, "yyyy-mm-dd"), Format(d, "dd/mm/yy"), Format(d, "d-m-yyyy"), Format(d, "yyyymmdd")
    Out Format(d, "dddd"), Format(d, "ddd"), Format(d, "mmmm"), Format(d, "mmm"), Format(d, "mmmm d, yyyy")
    Out Format(d, "hh:nn:ss"), Format(d, "h:n:s"), Format(d, "hh:nn AM/PM"), Format(d, "h:nn am/pm"), Format(d, "HH:mm")
    Out Format(d, "q"), Format(d, "y"), Format(d, "ww"), Format(d, "w"), Format(d, "yy")
    Out Format(d, "\Q q yyyy"), Format(d, """Day ""d"), Format(d, "dddd, mmmm dd")
    Out Format(d, "Short Date"), "|", Format(d, "Long Date"), "|", Format(d, "Medium Date"), "|", Format(d, "Short Time"), "|", Format(d, "Medium Time"), "|", Format(d, "Long Time")
    Out Format(#12:00:00 AM#, "hh:nn:ss AM/PM"), Format(#12:30:00 PM#, "h AM/PM"), Format(0.5, "hh:nn"), Format(45366, "yyyy-mm-dd")
    Out Format("2024-12-25", "dddd d mmmm"), Format(d, "General Date")
End Sub
