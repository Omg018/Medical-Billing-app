package com.medcare.billing;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private static final int VOICE_REQUEST_CODE = 4201;
    private static final int CAMERA_PERMISSION_CODE = 4202;
    private static final int IMPORT_FILE_REQUEST_CODE = 4203;
    private static final int NOTIFICATION_PERMISSION_CODE = 4204;
    private String pendingVoiceCallback = "__onAndroidVoiceResult";
    private String pendingImportedJson = "";
    private WebView offscreenPrintWebView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        WebView wv = getBridge().getWebView();
        wv.addJavascriptInterface(new AndroidDeviceBridge(), "AndroidDeviceBridge");
        wv.addJavascriptInterface(new AndroidPrintBridge(), "AndroidPrintBridge");
        wv.addJavascriptInterface(new AndroidVoiceBridge(), "AndroidVoiceBridge");
        wv.addJavascriptInterface(new AndroidShareBridge(), "AndroidShareBridge");
        wv.addJavascriptInterface(new AndroidCameraBridge(), "AndroidCameraBridge");
        wv.addJavascriptInterface(new AndroidImportBridge(), "AndroidImportBridge");
        wv.addJavascriptInterface(new AndroidNotificationBridge(), "AndroidNotificationBridge");

        DailyReminderReceiver.ensureChannels(this);

        handleIncomingJsonIntent(getIntent(), false);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge().getWebView();
                if (webView != null) {
                    webView.evaluateJavascript("window.handleAndroidBack ? window.handleAndroidBack() : false", value -> {
                        if (!"true".equals(value)) {
                            finish();
                        }
                    });
                } else {
                    finish();
                }
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingJsonIntent(intent, true);
    }

    private void handleIncomingJsonIntent(Intent intent, boolean notifyWeb) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }
        if (uri == null) return;
        readUriToPendingJson(uri, notifyWeb);
    }

    private boolean readUriToPendingJson(Uri uri, boolean notifyWeb) {
        if (uri == null) return false;
        try (InputStream is = getContentResolver().openInputStream(uri);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            if (is == null) return false;
            byte[] buf = new byte[8192];
            int n;
            int total = 0;
            while ((n = is.read(buf)) > 0) {
                total += n;
                if (total > 12 * 1024 * 1024) return false; // 12MB safety cap
                bos.write(buf, 0, n);
            }
            String content = bos.toString(StandardCharsets.UTF_8.name());
            if (!content.trim().isEmpty()) {
                synchronized (this) {
                    pendingImportedJson = content;
                }
                if (notifyWeb) {
                    WebView wv = getBridge().getWebView();
                    if (wv != null) {
                        wv.post(() -> wv.evaluateJavascript("window.__onAndroidExternalJson && window.__onAndroidExternalJson();", null));
                    }
                }
                return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    public class AndroidImportBridge {
        @JavascriptInterface
        public synchronized String consumePendingImportJson() {
            String out = pendingImportedJson;
            pendingImportedJson = "";
            return out != null ? out : "";
        }

        @JavascriptInterface
        public void pickBackupJsonFile() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(intent, IMPORT_FILE_REQUEST_CODE);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Cannot open file picker: " + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            });
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == VOICE_REQUEST_CODE && resultCode == Activity.RESULT_OK && data != null) {
            ArrayList<String> results = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (results != null && !results.isEmpty()) {
                String text = results.get(0);
                String quoted = JSONObject.quote(text);
                String cb = pendingVoiceCallback != null ? pendingVoiceCallback : "__onAndroidVoiceResult";
                WebView webView = getBridge().getWebView();
                if (webView != null) {
                    webView.post(() -> webView.evaluateJavascript("window[" + JSONObject.quote(cb) + "] && window[" + JSONObject.quote(cb) + "](" + quoted + ");", null));
                }
            }
        } else if (requestCode == IMPORT_FILE_REQUEST_CODE && resultCode == Activity.RESULT_OK && data != null) {
            Uri uri = data.getData();
            if (uri != null) {
                boolean ok = readUriToPendingJson(uri, true);
                if (!ok) {
                    Toast.makeText(MainActivity.this, "Selected file is empty or unreadable", Toast.LENGTH_SHORT).show();
                }
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERMISSION_CODE) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            WebView webView = getBridge().getWebView();
            if (webView != null) {
                webView.post(() -> webView.evaluateJavascript("window.__onAndroidCameraPermission && window.__onAndroidCameraPermission(" + granted + ");", null));
            }
        } else if (requestCode == NOTIFICATION_PERMISSION_CODE) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            WebView webView = getBridge().getWebView();
            if (webView != null) {
                webView.post(() -> webView.evaluateJavascript("window.__onAndroidNotifPermission && window.__onAndroidNotifPermission(" + granted + ");", null));
            }
        }
    }

    public class AndroidDeviceBridge {
        @SuppressLint("HardwareIds")
        @JavascriptInterface
        public String getDeviceId() {
            try {
                String androidId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
                if (androidId == null || androidId.isEmpty()) androidId = "MEDCARE-FALLBACK";
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                byte[] digest = md.digest(("MC_DEV:" + androidId).getBytes(StandardCharsets.UTF_8));
                return String.format(
                        Locale.US,
                        "MC-%02X%02X-%02X%02X-%02X%02X",
                        digest[0], digest[1], digest[2], digest[3], digest[4], digest[5]
                );
            } catch (Exception e) {
                return "MC-0000-0000-0000";
            }
        }
    }

    public class AndroidNotificationBridge {
        @JavascriptInterface
        public boolean hasNotificationPermission() {
            return DailyReminderReceiver.hasNotificationPermission(MainActivity.this);
        }

        @JavascriptInterface
        public boolean ensureNotificationPermission() {
            if (DailyReminderReceiver.hasNotificationPermission(MainActivity.this)) {
                return true;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                runOnUiThread(() -> ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        NOTIFICATION_PERMISSION_CODE
                ));
            }
            return false;
        }

        @JavascriptInterface
        public void syncImportantAlerts(
                String pushTitle,
                String pushBody,
                String fingerprint,
                boolean backupDue,
                String lastBackupDate,
                boolean dailyReminderEnabled,
                boolean forceNotifyNow
        ) {
            SharedPreferences prefs = getSharedPreferences(DailyReminderReceiver.PREFS_NAME, Context.MODE_PRIVATE);
            String prevFingerprint = prefs.getString("lastPushedFingerprint", "");
            prefs.edit()
                    .putBoolean("backupDue", backupDue)
                    .putString("lastBackupDate", lastBackupDate != null ? lastBackupDate : "")
                    .putString("lastSummaryBody", pushBody != null ? pushBody : "")
                    .putBoolean("dailyReminderEnabled", dailyReminderEnabled)
                    .apply();

            if (dailyReminderEnabled) {
                DailyReminderReceiver.scheduleDailyEveningReminder(MainActivity.this);
            } else {
                DailyReminderReceiver.cancelDailyEveningReminder(MainActivity.this);
            }

            if (!DailyReminderReceiver.hasNotificationPermission(MainActivity.this)) {
                return;
            }
            boolean hasUrgent = pushBody != null && !pushBody.trim().isEmpty() && !pushBody.contains("No urgent alerts");
            if (forceNotifyNow || (hasUrgent && fingerprint != null && !fingerprint.equals(prevFingerprint))) {
                if (fingerprint != null && !fingerprint.isEmpty()) {
                    prefs.edit().putString("lastPushedFingerprint", fingerprint).apply();
                }
                DailyReminderReceiver.postSystemNotification(
                        MainActivity.this,
                        DailyReminderReceiver.CHANNEL_ALERTS,
                        7101,
                        pushTitle != null ? pushTitle : "MedCare Important Alert",
                        pushBody != null ? pushBody : "Check your alerts in MedCare"
                );
            }
        }
    }

    public class AndroidCameraBridge {
        @JavascriptInterface
        public boolean ensureCameraPermission() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
            if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                return true;
            }
            runOnUiThread(() -> ActivityCompat.requestPermissions(
                    MainActivity.this,
                    new String[]{Manifest.permission.CAMERA},
                    CAMERA_PERMISSION_CODE
            ));
            return false;
        }
    }

    public class AndroidPrintBridge {
        @JavascriptInterface
        public void printPage(String htmlContent, String jobTitle) {
            runOnUiThread(() -> {
                WebView pv = new WebView(MainActivity.this);
                pv.getSettings().setJavaScriptEnabled(false);
                pv.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                        if (pm != null) {
                            String name = (jobTitle != null && !jobTitle.isEmpty()) ? jobTitle : "MedCare-A4-Invoice";
                            PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(name);
                            PrintAttributes attrs = new PrintAttributes.Builder()
                                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                    .build();
                            pm.print(name, adapter, attrs);
                        }
                        offscreenPrintWebView = null;
                    }
                });
                offscreenPrintWebView = pv;
                pv.loadDataWithBaseURL("file:///android_asset/public/", htmlContent, "text/html", "UTF-8", null);
            });
        }
    }

    public class AndroidVoiceBridge {
        @JavascriptInterface
        public void startVoiceSearch(String callbackFnName) {
            pendingVoiceCallback = callbackFnName;
            runOnUiThread(() -> {
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
                intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak medicine or cosmetic name...");
                try {
                    startActivityForResult(intent, VOICE_REQUEST_CODE);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Speech recognizer not available on device", Toast.LENGTH_SHORT).show();
                }
            });
        }
    }

    public class AndroidShareBridge {
        @JavascriptInterface
        public boolean saveToDownloads(String content, String fileName, String mimeType) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                return false;
            }
            try {
                String safeName = (fileName != null && !fileName.isEmpty()) ? fileName : "medcare-backup.json";
                String safeMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "application/json";
                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, safeMime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MedCare");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os == null) return false;
                    os.write(content.getBytes(StandardCharsets.UTF_8));
                    os.flush();
                }
                ContentValues doneValues = new ContentValues();
                doneValues.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, doneValues, null, null);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void shareBackup(String jsonContent, String fileName, String messageText, String targetPkg) {
            runOnUiThread(() -> {
                try {
                    String safeName = (fileName != null && !fileName.isEmpty()) ? fileName : "medcare-backup.json";
                    File outFile = new File(getCacheDir(), safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(jsonContent.getBytes(StandardCharsets.UTF_8));
                    }
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", outFile);
                    Intent intent = new Intent(Intent.ACTION_SEND);
                    String lower = safeName.toLowerCase(Locale.US);
                    intent.setType(lower.endsWith(".csv") ? "text/csv" : "application/json");
                    intent.putExtra(Intent.EXTRA_STREAM, uri);
                    if (messageText != null && !messageText.isEmpty()) {
                        intent.putExtra(Intent.EXTRA_TEXT, messageText);
                    }
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    if (targetPkg != null && !targetPkg.isEmpty()) {
                        intent.setPackage(targetPkg);
                        try {
                            startActivity(intent);
                            return;
                        } catch (Exception ignored) {
                            intent.setPackage(null);
                        }
                    }
                    startActivity(Intent.createChooser(intent, "Save or Share File"));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Share failed: " + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void copyText(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("MedCare", text));
                }
            });
        }
    }
}
