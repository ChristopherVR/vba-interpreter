VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "Counter"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit

Public Event Changed(ByVal OldValue As Long, ByVal NewValue As Long)
Public Event Overflowed()

Private m_value As Long
Private m_limit As Long
Private m_history As Collection

Private Sub Class_Initialize()
    m_limit = 100
    Set m_history = New Collection
End Sub

Private Sub Class_Terminate()
    Set m_history = Nothing
End Sub

Public Property Get Value() As Long
Attribute Value.VB_UserMemId = 0
Attribute Value.VB_Description = "The current count."
    Value = m_value
End Property

Public Property Let Value(ByVal newValue As Long)
    Dim old As Long
    old = m_value
    If newValue > m_limit Then
        RaiseEvent Overflowed
        Err.Raise vbObjectError + 513, "Counter", "Limit of " & m_limit & " exceeded"
    End If
    m_value = newValue
    m_history.Add old
    RaiseEvent Changed(old, newValue)
End Property

Public Property Get Limit() As Long
    Limit = m_limit
End Property

Friend Property Let Limit(ByVal v As Long)
    m_limit = v
End Property

Public Property Get History() As Collection
    Set History = m_history
End Property

Public Sub Increment(Optional ByVal by As Long = 1)
    Me.Value = m_value + by
End Sub

Public Function Snapshot() As Variant()
    Dim result() As Variant, i As Long
    If m_history.Count = 0 Then
        Snapshot = Array()
        Exit Function
    End If
    ReDim result(1 To m_history.Count)
    For i = 1 To m_history.Count
        result(i) = m_history(i)
    Next i
    Snapshot = result
End Function
