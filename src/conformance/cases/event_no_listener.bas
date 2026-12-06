' RaiseEvent with no listener does nothing; a listener that handles only some events; ByRef event arguments.
Option Explicit

Sub Main()
    Dim t As New CTimerSim
    t.Run 3
    Out "no listener ran fine", t.Ticks
    Dim w As New CWatcher
    w.Watch t
    t.Run 2
    Out "watched", w.Seen, t.LastNote
End Sub
