VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "CConfig"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = True
Attribute VB_Exposed = False
Option Explicit
Public Setting As String

Public Function Describe() As String
    Describe = "config(" & Setting & ")"
End Function

Public Function Create(ByVal s As String) As CConfig
    Dim c As New CConfig
    c.Setting = s
    Set Create = c
End Function
