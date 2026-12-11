# Preserve Capacitor & Custom JavascriptInterface Bridges
-keepclassmembers class com.medcare.billing.MainActivity$* {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*
