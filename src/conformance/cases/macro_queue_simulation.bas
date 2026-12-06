' A seeded checkout-queue simulation: arrivals drawn with Rnd, service times, waiting statistics per minute.
Option Explicit

Sub Main()
    Dim queue As New Collection, minute As Long, served As Long, totalWait As Long, maxLen As Long
    Dim busyUntil As Long, arrivals As Long, r As Single, timeline As String
    Rnd -1
    Randomize 2024
    For minute = 1 To 60
        r = Rnd()
        If r < 0.45 Then
            arrivals = arrivals + 1
            queue.Add minute
        End If
        If minute >= busyUntil And queue.Count > 0 Then
            totalWait = totalWait + (minute - queue(1))
            queue.Remove 1
            served = served + 1
            busyUntil = minute + 1 + Int(Rnd() * 3)
        End If
        If queue.Count > maxLen Then maxLen = queue.Count
        If minute Mod 10 = 0 Then timeline = timeline & queue.Count & " "
    Next
    Out "arrivals", arrivals, "served", served, "left in queue", queue.Count
    Out "max queue", maxLen, "average wait", Format(totalWait / served, "0.00")
    Out "queue every 10 minutes:", Trim(timeline)
End Sub
