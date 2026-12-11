package com.medcare.billing;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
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

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private static final int VOICE_REQUEST_CODE = 4201;
    private static final int CAMERA_PERMISSION_CODE = 4202;
    private String pendingVoiceCallback = "__onAndroidVoiceResult";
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
