' Two listeners on one source each receive the event; a ByRef counter accumulates both handlers.
Option Explicit

Sub Main()
    Dim s As New CPublisher
    Dim a As New CSubscriber, b As New CSubscriber
    a.Init "a", s
    b.Init "b", s
    Out "handlers that ran", s.Publish("hello")
    Out a.Got, b.Got
    a.Init "a", Nothing
    Out "after a unsubscribes", s.Publish("again")
    Out a.Got, b.Got
End Sub
