VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CT"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Public Tag As String
Public FailOnTerminate As Boolean

Private Sub Class_Initialize()
    Out "  init"
End Sub

Private Sub Class_Terminate()
    Out "  terminate " & Tag
    If FailOnTerminate Then Err.Raise 6001, , "from terminate"
End Sub

Public Function Self() As CT
    Set Self = Me
End Function
