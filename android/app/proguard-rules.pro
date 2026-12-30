# LedgerMate Android R8 / ProGuard Keep Rules

# Keep MainActivity and its @JavascriptInterface AndroidBridge methods intact
-keepclassmembers class com.jeeva.ledgermate.MainActivity {
    public *;
    private *;
}
-keepclassmembers class com.jeeva.ledgermate.MainActivity$AndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface,Annotation,*Annotation*

# Keep WorkManager worker, BroadcastReceivers & Home Screen Widget invoked via Manifest / reflection
-keep public class com.jeeva.ledgermate.BackgroundReminderWorker { *; }
-keep public class com.jeeva.ledgermate.BootReceiver { *; }
-keep public class com.jeeva.ledgermate.AlarmReceiver { *; }
-keep public class com.jeeva.ledgermate.ExactAlarmReceiver { *; }
-keep public class com.jeeva.ledgermate.NotificationActionReceiver { *; }
-keep public class com.jeeva.ledgermate.LedgerMateDuesWidget { *; }
-keep public class com.jeeva.ledgermate.LedgerMateQuickAddWidget { *; }
-keep public class com.jeeva.ledgermate.UpiNotificationListener { *; }
-keep public class com.jeeva.ledgermate.NotificationHelper { *; }
-keep public class com.jeeva.ledgermate.NotificationScheduler { *; }

# Keep WorkManager & Biometric constructors
-keepclassmembers class * extends androidx.work.Worker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-dontwarn org.chromium.**
-dontwarn androidx.webkit.**
