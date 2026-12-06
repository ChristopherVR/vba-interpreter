VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CTimerSim"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Event Tick(ByVal n As Long)
Public Event Done(ByRef note As String)
Public Event Unhandled()
Public Ticks As Long
Public LastNote As String

Public Sub Run(ByVal n As Long)
    Dim i As Long, note As String
    For i = 1 To n
        Ticks = Ticks + 1
        RaiseEvent Tick(i)
    Next
    RaiseEvent Unhandled
    note = "original"
    RaiseEvent Done(note)
    LastNote = note
End Sub
