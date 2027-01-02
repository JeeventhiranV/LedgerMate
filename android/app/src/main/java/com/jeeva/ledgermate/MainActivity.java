package com.jeeva.ledgermate;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.ActivityManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.Signature;
import android.content.res.ColorStateList;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaScannerConnection;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.speech.RecognizerIntent;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayOutputStream;
import java.security.KeyStore;
import java.security.MessageDigest;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.documentfile.provider.DocumentFile;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends AppCompatActivity {

    private static final String APP_URL = "https://jeeventhiranv.github.io/LedgerMate/";
    private static final String NOTIF_CHANNEL_ID = "ledgermate_reminders_channel";
    private static final String NOTIF_CHANNEL_NAME = "LedgerMate Bill Dues & Reminders";

    private WebView webView;
    private SwipeRefreshLayout swipeRefreshLayout;
    private FrameLayout nativeSplashOverlay;
    private boolean splashDismissed = false;
    private volatile boolean useBundledOfflineShell = false;
    private volatile boolean modalOrPopupOpen = false;
    private volatile boolean touchInsideScrollable = false;
    private Boolean cachedHasBundledIndex = null;
    private long lastBackPressMs = 0L;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private ValueCallback<Uri[]> filePathCallback;
    private final ExecutorService executorService = Executors.newFixedThreadPool(4);
    private File pendingInstallApk = null;
    private String pendingInstallCallbackId = null;
    private String pendingDeepLinkRoute = null;
    private String pendingSharedDocumentJson = null;
    private volatile String lastSyncedDuesPayload = null;
    private volatile String currentLoadedWebUrl = APP_URL;
    private ConnectivityManager.NetworkCallback nativeNetworkCallback = null;
    private volatile boolean lastKnownNetworkOnline = true;
    private static final String THEME_PREFS = "lm_native_ui_prefs";
    private static final String KEY_THEME_IS_DARK = "lm_native_theme_is_dark";
    private static final String KEY_SCREEN_SECURE = "lm_screen_secure";
    private static final String KEY_CRASH_LOG = "lm_native_last_crash";
    private static final String KEYSTORE_ALIAS = "lm_biometric_vault_key_v1";

    private final ActivityResultLauncher<String> requestNotificationPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), isGranted -> {
                // Permission handled
            });

    private final ActivityResultLauncher<Intent> fileChooserLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (filePathCallback != null) {
                    Uri[] results = null;
                    if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                        if (result.getData().getClipData() != null) {
                            int count = result.getData().getClipData().getItemCount();
                            results = new Uri[count];
                            for (int i = 0; i < count; i++) {
                                results[i] = result.getData().getClipData().getItemAt(i).getUri();
                            }
                        } else if (result.getData().getData() != null) {
                            results = new Uri[]{result.getData().getData()};
                        }
                    }
                    if (results != null) {
                        for (Uri u : results) {
                            try {
                                getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            } catch (Throwable ignored) {}
                        }
                    }
                    filePathCallback.onReceiveValue(results);
                    filePathCallback = null;
                }
            }
    );

    private long getInstalledVersionCode() {
        try {
            PackageManager pm = getPackageManager();
            PackageInfo pInfo = pm.getPackageInfo(getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return pInfo.getLongVersionCode();
            } else {
                return pInfo.versionCode;
            }
        } catch (Exception e) {
            return 1;
        }
    }

    private long getArchiveVersionCode(PackageInfo archiveInfo) {
        if (archiveInfo == null) return 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return archiveInfo.getLongVersionCode();
        } else {
            return archiveInfo.versionCode;
        }
    }

    private String pendingFolderCallbackId = null;
    private String pendingFolderType = "backup"; // "backup" or "media"
    private String pendingSpeechCallbackId = null;

    private final ActivityResultLauncher<Intent> speechRecognizerLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                String cbId = pendingSpeechCallbackId;
                pendingSpeechCallbackId = null;
                if (cbId == null) return;
                try {
                    if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                        ArrayList<String> matches = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                        String spoken = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                        JSONObject resp = new JSONObject();
                        resp.put("status", "success");
                        resp.put("transcript", spoken != null ? spoken : "");
                        returnToJs(cbId, resp.toString());
                    } else {
                        sendError(cbId, "Voice dictation cancelled");
                    }
                } catch (Exception e) {
                    sendError(cbId, "Speech bridge error: " + e.getMessage());
                }
            }
    );

    private final ActivityResultLauncher<Intent> folderPickerLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                String callbackId = pendingFolderCallbackId;
                pendingFolderCallbackId = null;
                String folderType = (pendingFolderType != null) ? pendingFolderType : "backup";
                if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                    Uri treeUri = result.getData().getData();
                    if (treeUri != null) {
                        try {
                            final int takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                            getContentResolver().takePersistableUriPermission(treeUri, takeFlags);

                            String folderName = getFolderDisplayName(treeUri);
                            if ("media".equals(folderType)) {
                                SharedPreferences mediaPrefs = getSharedPreferences("ledgermate_media_prefs", Context.MODE_PRIVATE);
                                mediaPrefs.edit()
                                        .putString("media_folder_uri", treeUri.toString())
                                        .putString("media_folder_name", folderName)
                                        .apply();
                            } else {
                                SharedPreferences backupPrefs = getSharedPreferences("ledgermate_backup_prefs", Context.MODE_PRIVATE);
                                backupPrefs.edit()
                                        .putString("backup_folder_uri", treeUri.toString())
                                        .putString("backup_folder_name", folderName)
                                        .apply();
                            }

                            JSONObject resp = new JSONObject();
                            resp.put("status", "success");
                            resp.put("type", folderType);
                            resp.put("uri", treeUri.toString());
                            resp.put("folderName", folderName);
                            returnToJs(callbackId, resp.toString());
                            return;
                        } catch (Exception e) {
                            sendError(callbackId, "Failed to persist folder permission: " + e.getMessage());
                            return;
                        }
                    }
                }
                sendError(callbackId, "Folder selection cancelled or failed");
            }
    );

    /**
     * Preserves original modified timestamp across all Android versions using:
     * 1. Os.futimens on ParcelFileDescriptor (direct Linux kernel inode mtime update)
     * 2. DocumentsContract COLUMN_LAST_MODIFIED SAF provider metadata
     * 3. Physical File.setLastModified
     * 4. MediaScannerConnection scanFile (triggers Android Gallery / MediaStore EXIF indexing)
     * 5. MediaStore MediaColumns.DATE_MODIFIED update
     */
    private void trySetLastModified(Uri fileUri, long lastModified) {
        if (lastModified <= 0 || fileUri == null) return;

        // Method 1: Os.futimens via reflection on ParcelFileDescriptor (direct kernel inode mtime update if supported)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                try (ParcelFileDescriptor pfd = getContentResolver().openFileDescriptor(fileUri, "rw")) {
                    if (pfd != null) {
                        try {
                            long sec = lastModified / 1000;
                            long nsec = (lastModified % 1000) * 1000000;
                            Class<?> osClass = Class.forName("android.system.Os");
                            Class<?> timespecClass = Class.forName("android.system.StructTimespec");
                            java.lang.reflect.Constructor<?> ctor = timespecClass.getConstructor(long.class, long.class);
                            Object t1 = ctor.newInstance(sec, nsec);
                            Object t2 = ctor.newInstance(sec, nsec);
                            Object timesArray = java.lang.reflect.Array.newInstance(timespecClass, 2);
                            java.lang.reflect.Array.set(timesArray, 0, t1);
                            java.lang.reflect.Array.set(timesArray, 1, t2);
                            java.lang.reflect.Method futimensMethod = osClass.getMethod("futimens", java.io.FileDescriptor.class, timesArray.getClass());
                            futimensMethod.invoke(null, pfd.getFileDescriptor(), timesArray);
                        } catch (Throwable ignored) {}
                    }
                }
            }
        } catch (Throwable ignored) {}

        // Method 2: SAF DocumentsContract COLUMN_LAST_MODIFIED
        try {
            ContentValues values = new ContentValues();
            values.put(DocumentsContract.Document.COLUMN_LAST_MODIFIED, lastModified);
            getContentResolver().update(fileUri, values, null, null);
        } catch (Throwable ignored) {}

        // Method 3: Resolve physical File path for File.setLastModified & MediaScanner
        try {
            if ("com.android.externalstorage.documents".equals(fileUri.getAuthority())) {
                String docId = DocumentsContract.getDocumentId(fileUri);
                if (docId != null) {
                    String[] split = docId.split(":", 2);
                    if (split.length == 2) {
                        String type = split[0];
                        String relativePath = split[1];
                        File targetFile = null;
                        if ("primary".equalsIgnoreCase(type)) {
                            targetFile = new File(Environment.getExternalStorageDirectory(), relativePath);
                        } else {
                            File[] externalMediaDirs = ContextCompat.getExternalFilesDirs(this, null);
                            for (File dir : externalMediaDirs) {
                                if (dir != null) {
                                    String path = dir.getAbsolutePath();
                                    int index = path.indexOf("/Android/data");
                                    if (index > 0) {
                                        String root = path.substring(0, index);
                                        File candidate = new File(root, relativePath);
                                        if (candidate.exists()) {
                                            targetFile = candidate;
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                        if (targetFile != null && targetFile.exists()) {
                            targetFile.setLastModified(lastModified);
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                try {
                                    java.nio.file.Files.setLastModifiedTime(
                                        targetFile.toPath(),
                                        java.nio.file.attribute.FileTime.fromMillis(lastModified)
                                    );
                                } catch (Throwable ignored) {}
                            }

                            // Method 4: Notify Android MediaStore / Gallery scanner
                            MediaScannerConnection.scanFile(this, new String[]{targetFile.getAbsolutePath()}, null, null);

                            // Method 5: Update MediaStore DATE_MODIFIED & DATE_TAKEN
                            try {
                                ContentValues mValues = new ContentValues();
                                mValues.put(MediaStore.MediaColumns.DATE_MODIFIED, lastModified / 1000);
                                mValues.put("datetaken", lastModified);
                                getContentResolver().update(
                                    MediaStore.Files.getContentUri("external"),
                                    mValues,
                                    MediaStore.MediaColumns.DATA + "=?",
                                    new String[]{targetFile.getAbsolutePath()}
                                );
                            } catch (Throwable ignored) {}

                            try {
                                sendBroadcast(new Intent(Intent.ACTION_MEDIA_SCANNER_SCAN_FILE, Uri.fromFile(targetFile)));
                            } catch (Throwable ignored) {}
                        }
                    }
                }
            }
        } catch (Throwable ignored) {}
    }


    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createNotificationChannel();
        checkAndRequestNotificationPermission();
        installCrashReporter();

        SharedPreferences uiPrefs = getSharedPreferences(THEME_PREFS, Context.MODE_PRIVATE);
        boolean isDarkTheme = uiPrefs.getBoolean(KEY_THEME_IS_DARK, false);
        if (uiPrefs.getBoolean(KEY_SCREEN_SECURE, false)) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        }
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        applySystemBarTheme(isDarkTheme);
        // Prefer live GitHub Pages deployment when online; fall back to bundled offline assets when offline
        if (!isNetworkAvailable() && hasBundledIndex()) {
            useBundledOfflineShell = true;
        }

        // Initialize Background Reminder Services off the main thread to avoid cold-boot StrictMode/ANR jank
        executorService.execute(() -> {
            try {
                BootReceiver.schedulePeriodicReminderWork(MainActivity.this);
                AlarmReceiver.scheduleDailyReminderAlarm(MainActivity.this);
            } catch (Exception ignored) {}
        });
        registerNetworkMonitor();

        FrameLayout rootContainer = new FrameLayout(this);
        int coldBg = Color.parseColor(isDarkTheme ? "#0B1220" : "#F4F7FC");
        rootContainer.setBackgroundColor(coldBg);

        webView = new WebView(this);
        webView.setBackgroundColor(coldBg);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setHapticFeedbackEnabled(false);

        swipeRefreshLayout = new SwipeRefreshLayout(this);
        swipeRefreshLayout.setColorSchemeColors(
                Color.parseColor("#00D4B4"),
                Color.parseColor("#38BDF8"),
                Color.parseColor("#8B5CF6")
        );
        swipeRefreshLayout.setProgressBackgroundColorSchemeColor(Color.parseColor(isDarkTheme ? "#111827" : "#FFFFFF"));
        swipeRefreshLayout.addView(webView, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        swipeRefreshLayout.setOnChildScrollUpCallback((parent, child) ->
                modalOrPopupOpen
                        || touchInsideScrollable
                        || (webView != null && webView.getScrollY() > 2)
        );
        swipeRefreshLayout.setOnRefreshListener(() -> {
            if (isNetworkAvailable()) {
                useBundledOfflineShell = false;
            }
            if (webView != null) {
                webView.evaluateJavascript(
                        "if(window.LM_triggerNativePullRefresh){window.LM_triggerNativePullRefresh();}else{window.AndroidBridge?.setPullRefreshComplete?.();}",
                        null
                );
            }
            mainHandler.postDelayed(() -> {
                if (swipeRefreshLayout != null && swipeRefreshLayout.isRefreshing()) {
                    swipeRefreshLayout.setRefreshing(false);
                }
            }, 4500);
        });

        rootContainer.addView(swipeRefreshLayout, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        nativeSplashOverlay = buildNativeSplashOverlay();
        rootContainer.addView(nativeSplashOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(rootContainer);

        // Failsafe splash dismissal in case slow network stalls JS bootstrap
        mainHandler.postDelayed(this::dismissNativeSplash, 6000);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);

        // Sanitize User-Agent to prevent Google OAuth "disallowed_useragent" (403) in WebView
        String defaultUa = settings.getUserAgentString();
        String sanitizedUa = (defaultUa != null)
                ? defaultUa.replace("; wv", "").replaceAll("Version/\\d+\\.\\d+", "")
                : null;
        if (sanitizedUa != null) {
            settings.setUserAgentString(sanitizedUa);
        }

        // Enable third-party cookies for seamless OAuth session exchanges
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        // Native Android Bridge for Web Notifications, Stocks & Gold Rates
        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            if (url == null || url.trim().isEmpty()) return;
            String inferredName = "LedgerMate_Export";
            if (contentDisposition != null && !contentDisposition.isEmpty()) {
                Matcher m = Pattern.compile("filename\\*?=(?:UTF-8'')?\"?([^\";\\r\\n]+)\"?", Pattern.CASE_INSENSITIVE).matcher(contentDisposition);
                if (m.find() && m.group(1) != null && !m.group(1).trim().isEmpty()) {
                    inferredName = m.group(1).trim();
                }
            }
            final String safeMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType.split(";")[0].trim() : "application/octet-stream";
            if ("application/pdf".equalsIgnoreCase(safeMime) && !inferredName.toLowerCase().endsWith(".pdf")) {
                inferredName += ".pdf";
            }
            final String finalName = inferredName;
            if (url.startsWith("data:")) {
                int comma = url.indexOf(',');
                if (comma > 0) {
                    String b64 = url.substring(comma + 1);
                    new AndroidBridge().saveExportFile(b64, finalName, safeMime, false, "");
                }
                return;
            }
            if (url.startsWith("blob:")) {
                String js = "(async function(){try{var r=await fetch(" + JSONObject.quote(url) + ");var b=await r.blob();var rd=new FileReader();rd.onloadend=function(){var res=rd.result||'';var idx=res.indexOf(',');if(idx>0&&window.AndroidBridge&&window.AndroidBridge.saveExportFile){window.AndroidBridge.saveExportFile(res.slice(idx+1)," + JSONObject.quote(finalName) + "," + JSONObject.quote(safeMime) + ",false,'');}};rd.readAsDataURL(b);}catch(e){}})();";
                webView.evaluateJavascript(js, null);
                return;
            }
            try {
                if (isSafeExternalLaunchUrl(url)) {
                    Intent ext = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    ext.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(ext);
                }
            } catch (Exception ignored) {}
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                if (url != null && !url.isEmpty()) {
                    currentLoadedWebUrl = url;
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request != null && request.getUrl() != null) {
                    return handleUrlLoading(view, request.getUrl().toString());
                }
                return false;
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrlLoading(view, url);
            }

            private boolean handleUrlLoading(WebView view, String url) {
                if (url == null) return false;

                // 1. If direct HTTP(S) PDF link, launch in external/system PDF reader instead of loading raw bytes into WebView
                if (isPdfUrl(url) && (url.startsWith("https://") || url.startsWith("http://"))) {
                    launchPdfViewerIntent(url, "Study Document");
                    return true;
                }

                // 2. If internal or auth url, let the WebView handle it directly (return false)
                if (isInternalOrAuthUrl(url)) {
                    return false;
                }

                // 3. External URLs: open in external browser or app only for safe external schemes
                try {
                    if (isSafeExternalLaunchUrl(url)) {
                        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    }
                    return true;
                } catch (Exception e) {
                    return true;
                }
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && request != null && request.getUrl() != null) {
                    if (useBundledOfflineShell || !isNetworkAvailable()) {
                        WebResourceResponse localResp = serveBundledAssetIfAvailable(request.getUrl().toString());
                        if (localResp != null) {
                            return localResp;
                        }
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url != null && !url.isEmpty()) {
                    currentLoadedWebUrl = url;
                }
                modalOrPopupOpen = false;
                touchInsideScrollable = false;
                if (swipeRefreshLayout != null) {
                    swipeRefreshLayout.setEnabled(true);
                    if (swipeRefreshLayout.isRefreshing()) swipeRefreshLayout.setRefreshing(false);
                }
                executorService.execute(() -> {
                    try {
                        CookieManager.getInstance().flush();
                    } catch (Exception ignored) {}
                });
                mainHandler.postDelayed(MainActivity.this::dismissNativeSplash, 350);
                if (pendingDeepLinkRoute != null && !pendingDeepLinkRoute.isEmpty() && url != null && url.contains("LedgerMate")) {
                    final String routeToOpen = pendingDeepLinkRoute;
                    pendingDeepLinkRoute = null;
                    view.post(() -> view.evaluateJavascript(
                            "if (window.LM_DeepLink && typeof window.LM_DeepLink.navigate === 'function') { window.LM_DeepLink.navigate(" + JSONObject.quote(routeToOpen) + "); }",
                            null
                    ));
                }
                if (pendingSharedDocumentJson != null && !pendingSharedDocumentJson.isEmpty() && url != null && url.contains("LedgerMate")) {
                    final String docJson = pendingSharedDocumentJson;
                    pendingSharedDocumentJson = null;
                    view.postDelayed(() -> view.evaluateJavascript(
                            "if (window.LM_handleSharedStatementFile) { window.LM_handleSharedStatementFile(" + docJson + "); }",
                            null
                    ), 450);
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    runOnUiThread(() -> {
                        try {
                            if (webView != null) {
                                ViewGroup parent = (ViewGroup) webView.getParent();
                                if (parent != null) parent.removeView(webView);
                                webView.destroy();
                                webView = null;
                            }
                            recreate();
                        } catch (Exception ignored) {}
                    });
                    return true;
                }
                return super.onRenderProcessGone(view, detail);
            }

            @Override
            public void onReceivedError(WebView view, android.webkit.WebResourceRequest request, android.webkit.WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                    String failingUrl = request.getUrl() != null ? request.getUrl().toString() : APP_URL;
                    if (!failingUrl.startsWith("data:") && !failingUrl.startsWith("about:")) {
                        if (!useBundledOfflineShell && hasBundledIndex()) {
                            useBundledOfflineShell = true;
                            view.post(() -> view.loadUrl(failingUrl));
                        } else {
                            dismissNativeSplash();
                            renderOfflineFallbackPage(view, failingUrl);
                        }
                    }
                }
            }

            private String escHtml(String v) {
                if (v == null) return "";
                return v.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                        .replace("\"", "&quot;").replace("'", "&#39;");
            }

            private void renderOfflineFallbackPage(WebView view, String retryUrl) {
                try {
                    SharedPreferences prefs = getSharedPreferences(BackgroundReminderWorker.PREFS_NAME, Context.MODE_PRIVATE);
                    String rawJson = prefs.getString(BackgroundReminderWorker.KEY_DUES_PAYLOAD, "{}");
                    JSONObject dues = NotificationScheduler.parseJsonObjectSafe(rawJson);
                    org.json.JSONArray remsArr = dues.optJSONArray("reminders");
                    org.json.JSONArray cardsArr = dues.optJSONArray("creditCards");
                    org.json.JSONArray loansArr = dues.optJSONArray("loans");
                    org.json.JSONArray emisArr = dues.optJSONArray("emiLoans");

                    int remCount = remsArr != null ? remsArr.length() : 0;
                    int cardCount = cardsArr != null ? cardsArr.length() : 0;
                    int loanCount = (loansArr != null ? loansArr.length() : 0) + (emisArr != null ? emisArr.length() : 0);

                    StringBuilder itemsHtml = new StringBuilder();
                    int shown = 0;
                    if (cardsArr != null) {
                        for (int i = 0; i < cardsArr.length() && shown < 4; i++) {
                            JSONObject c = cardsArr.optJSONObject(i);
                            if (c == null) continue;
                            double bal = c.optDouble("balance", c.optDouble("current_due", 0));
                            if (bal <= 0) continue;
                            itemsHtml.append("<div class='item'><span>💳 ").append(escHtml(c.optString("name", "Credit Card")))
                                    .append("</span><strong>₹").append(Math.round(bal)).append("</strong></div>");
                            shown++;
                        }
                    }
                    if (remsArr != null) {
                        for (int i = 0; i < remsArr.length() && shown < 6; i++) {
                            JSONObject r = remsArr.optJSONObject(i);
                            if (r == null || r.optBoolean("completed", false)) continue;
                            String dd = r.optString("dueDate", "");
                            itemsHtml.append("<div class='item'><span>🔔 ").append(escHtml(r.optString("title", "Reminder")))
                                    .append("</span><span class='muted'>").append(escHtml(dd)).append("</span></div>");
                            shown++;
                        }
                    }

                    String safeRetry = retryUrl != null && retryUrl.startsWith("http") ? retryUrl : APP_URL;
                    String listBlock = itemsHtml.length() > 0
                            ? "<div class='list'>" + itemsHtml.toString() + "</div>"
                            : "";
                    String html = "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                            + "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#070a17;color:#f8fafc;font-family:sans-serif;padding:20px;}"
                            + ".card{max-width:420px;width:100%;background:#0f162e;border:1px solid #243056;border-radius:18px;padding:22px;text-align:center;}"
                            + "h2{margin:0 0 8px;color:#00f0ff;font-size:20px;}p{color:#94a3b8;font-size:13px;line-height:1.5;}"
                            + ".stats{background:#151e3d;border-radius:12px;padding:12px;margin:14px 0;font-size:12px;color:#cbd5e1;}"
                            + ".list{background:#111936;border-radius:12px;padding:10px 12px;margin:10px 0 16px;text-align:left;}"
                            + ".item{display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);font-size:12px;}"
                            + ".item:last-child{border-bottom:none;}.muted{color:#94a3b8;font-size:11px;}"
                            + "button{width:100%;padding:12px;border:none;border-radius:10px;background:#10b981;color:#fff;font-weight:700;font-size:14px;cursor:pointer;}</style></head>"
                            + "<body><div class='card'><h2>⚡ Offline Snapshot</h2>"
                            + "<p>No active internet connection to refresh the web shell. Your upcoming commitments &amp; exact alarms remain active:</p>"
                            + "<div class='stats'>🔔 <strong>" + remCount + "</strong> reminders · 💳 <strong>" + cardCount
                            + "</strong> cards · 🏦 <strong>" + loanCount + "</strong> loans armed</div>"
                            + listBlock
                            + "<button onclick=\"window.location.replace(" + JSONObject.quote(safeRetry) + ")\">🔄 Retry Connection</button></div></body></html>";
                    view.loadDataWithBaseURL(APP_URL, html, "text/html", "UTF-8", null);
                } catch (Exception ignored) {}
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                Uri origin = request.getOrigin();
                boolean trustedOrigin = origin != null && isTrustedAppOrigin(origin.toString());
                runOnUiThread(() -> {
                    if (trustedOrigin) {
                        request.grant(request.getResources());
                    } else {
                        request.deny();
                    }
                });
            }

    private boolean isStrictlyMediaPicker(String[] acceptTypes) {
        if (acceptTypes == null || acceptTypes.length == 0) return false;
        for (String type : acceptTypes) {
            if (type == null) continue;
            String t = type.trim().toLowerCase();
            if (t.isEmpty() || t.equals("*/*")) return false;
            // If it starts with a file extension or matches non-media mime types, it's not strictly media
            if (t.startsWith(".") || t.contains("json") || t.contains("csv") || t.contains("gz") ||
                    t.contains("gzip") || t.contains("octet-stream") || t.contains("pdf") ||
                    t.contains("zip") || t.contains("text/")) {
                return false;
            }
            if (!t.startsWith("image/") && !t.startsWith("video/")) {
                return false;
            }
        }
        return true;
    }


            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (MainActivity.this.filePathCallback != null) {
                    MainActivity.this.filePathCallback.onReceiveValue(null);
                }
                MainActivity.this.filePathCallback = filePathCallback;

                try {
                    String[] acceptTypes = fileChooserParams.getAcceptTypes();
                    boolean isMultiple = (fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                    boolean strictlyMedia = isStrictlyMediaPicker(acceptTypes);

                    Intent chooser;
                    if (!strictlyMedia) {
                        // Document / Backup / General file picker allowing browsing all device folders, Downloads, SD card, Drive
                        Intent docIntent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        docIntent.addCategory(Intent.CATEGORY_OPENABLE);
                        docIntent.setType("*/*");
                        if (isMultiple) {
                            docIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                        }
                        docIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);

                        // Map extensions to valid MIME types so DocumentsUI never rejects or greys out archives
                        List<String> validMimeTypes = new ArrayList<>();
                        boolean allowAllFiles = false;

                        if (acceptTypes == null || acceptTypes.length == 0) {
                            allowAllFiles = true;
                        } else {
                            for (String t : acceptTypes) {
                                if (t == null) continue;
                                String trimmed = t.trim().toLowerCase();
                                if (trimmed.isEmpty() || trimmed.equals("*/*")) {
                                    allowAllFiles = true;
                                    break;
                                }
                                if (trimmed.equals(".json") || trimmed.equals("application/json")) {
                                    validMimeTypes.add("application/json");
                                } else if (trimmed.equals(".pdf") || trimmed.equals("application/pdf")) {
                                    validMimeTypes.add("application/pdf");
                                } else if (trimmed.equals(".docx")) {
                                    validMimeTypes.add("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
                                    validMimeTypes.add("application/msword");
                                } else if (trimmed.equals(".xlsx")) {
                                    validMimeTypes.add("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
                                    validMimeTypes.add("application/vnd.ms-excel");
                                } else if (trimmed.equals(".xls")) {
                                    validMimeTypes.add("application/vnd.ms-excel");
                                    validMimeTypes.add("text/html");
                                } else if (trimmed.equals(".csv") || trimmed.equals(".tsv") || trimmed.equals(".txt")
                                        || trimmed.equals("text/csv") || trimmed.equals("text/plain")) {
                                    validMimeTypes.add("text/csv");
                                    validMimeTypes.add("text/tab-separated-values");
                                    validMimeTypes.add("text/comma-separated-values");
                                    validMimeTypes.add("text/plain");
                                } else if (trimmed.equals(".gz") || trimmed.equals(".gzip") || trimmed.equals(".json.gz") ||
                                        trimmed.equals("application/gzip") || trimmed.equals("application/x-gzip")) {
                                    validMimeTypes.add("application/gzip");
                                    validMimeTypes.add("application/x-gzip");
                                    validMimeTypes.add("application/octet-stream"); // Android SAF commonly tags .gz as octet-stream
                                } else if (trimmed.equals("application/octet-stream")) {
                                    validMimeTypes.add("application/octet-stream");
                                } else if (trimmed.contains("/")) {
                                    validMimeTypes.add(trimmed);
                                } else if (trimmed.startsWith(".")) {
                                    String ext = trimmed.substring(1);
                                    String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                                    if (mime != null) {
                                        validMimeTypes.add(mime);
                                    } else {
                                        allowAllFiles = true;
                                    }
                                }
                            }
                        }

                        if (!allowAllFiles && !validMimeTypes.isEmpty()) {
                            Set<String> set = new LinkedHashSet<>(validMimeTypes);
                            docIntent.putExtra(Intent.EXTRA_MIME_TYPES, set.toArray(new String[0]));
                        }

                        Intent getContentIntent = new Intent(Intent.ACTION_GET_CONTENT);
                        getContentIntent.addCategory(Intent.CATEGORY_OPENABLE);
                        getContentIntent.setType("*/*");
                        if (isMultiple) {
                            getContentIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                        }
                        if (!allowAllFiles && !validMimeTypes.isEmpty()) {
                            Set<String> set = new LinkedHashSet<>(validMimeTypes);
                            getContentIntent.putExtra(Intent.EXTRA_MIME_TYPES, set.toArray(new String[0]));
                        }

                        chooser = Intent.createChooser(docIntent, "Select Backup or File");
                        chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{getContentIntent});
                    } else {
                        // Media-focused picker (Gallery / Photos) with folder browser option
                        Intent mediaIntent = fileChooserParams.createIntent();
                        if (isMultiple) {
                            mediaIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                        }

                        Intent docIntent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        docIntent.addCategory(Intent.CATEGORY_OPENABLE);
                        docIntent.setType("*/*");
                        docIntent.putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes);
                        if (isMultiple) {
                            docIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                        }
                        docIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                        chooser = Intent.createChooser(mediaIntent, "Select Photos or Videos");
                        chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{docIntent});
                    }

                    fileChooserLauncher.launch(chooser);
                    return true;
                } catch (Exception e) {
                    try {
                        Intent fallbackIntent = fileChooserParams.createIntent();
                        fileChooserLauncher.launch(fallbackIntent);
                        return true;
                    } catch (Exception fallbackErr) {
                        MainActivity.this.filePathCallback = null;
                        return false;
                    }
                }
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Confirmation")
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (dialog, which) -> result.confirm())
                        .setNegativeButton(android.R.string.cancel, (dialog, which) -> result.cancel())
                        .setOnCancelListener(dialog -> result.cancel())
                        .setCancelable(true)
                        .show();
                return true;
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Alert")
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (dialog, which) -> result.confirm())
                        .setOnCancelListener(dialog -> result.confirm())
                        .setCancelable(true)
                        .show();
                return true;
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView.HitTestResult result = view.getHitTestResult();
                String data = result.getExtra();
                if (data != null && isInternalOrAuthUrl(data)) {
                    view.loadUrl(data);
                    return false;
                }
                return false;
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView == null) {
                    finish();
                    return;
                }
                webView.evaluateJavascript(
                        "(function(){return window.LM_handleAndroidBack ? window.LM_handleAndroidBack() : 'native';})()",
                        result -> {
                            String trimmed = result != null ? result.replace("\"", "").trim() : "native";
                            if ("handled".equals(trimmed)) {
                                return;
                            }
                            if ("exit".equals(trimmed)) {
                                long now = System.currentTimeMillis();
                                if (now - lastBackPressMs < 2000L) {
                                    finish();
                                } else {
                                    lastBackPressMs = now;
                                    Toast.makeText(MainActivity.this, "Press back again to exit", Toast.LENGTH_SHORT).show();
                                }
                                return;
                            }
                            if (webView.canGoBack()) {
                                webView.goBack();
                            } else {
                                finish();
                            }
                        }
                );
            }
        });

        handleIntent(getIntent());

        if (savedInstanceState == null && webView.getUrl() == null) {
            if (pendingDeepLinkRoute != null && !pendingDeepLinkRoute.isEmpty()) {
                String bootUrl = resolveTargetUrl(pendingDeepLinkRoute);
                pendingDeepLinkRoute = null;
                webView.loadUrl(bootUrl);
            } else {
                webView.loadUrl(APP_URL);
            }
        }
    }

    private boolean isDebugBuild() {
        return (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    private boolean isTrustedAppOrigin(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(url.trim());
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) return false;
            String lh = host.toLowerCase();
            if ("https".equalsIgnoreCase(scheme) && lh.equals("jeeventhiranv.github.io")) {
                String path = uri.getPath();
                return path == null || path.isEmpty() || "/".equals(path) || path.startsWith("/LedgerMate");
            }
            if (isDebugBuild() && ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                    && (lh.equals("localhost") || lh.equals("127.0.0.1"))) {
                return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    private boolean isSafeExternalLaunchUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(url.trim());
            String scheme = uri.getScheme();
            if (scheme == null) return false;
            String ls = scheme.toLowerCase();
            return ls.equals("https") || ls.equals("http") || ls.equals("mailto")
                    || ls.equals("tel") || ls.equals("upi") || ls.equals("geo");
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isUriInsideAppPrivateStorage(Uri uri) {
        if (uri == null || !"file".equalsIgnoreCase(uri.getScheme())) return false;
        try {
            String rawPath = uri.getPath();
            if (rawPath == null) return true;
            String canonical = new File(rawPath).getCanonicalPath();
            String pkg = getPackageName();
            if (canonical.startsWith("/proc/") || canonical.startsWith("/data/data/" + pkg) || canonical.startsWith("/data/user/")) {
                return canonical.contains("/" + pkg + "/") || canonical.equals("/data/data/" + pkg) || canonical.startsWith("/proc/");
            }
            File dataDir = new File(getApplicationInfo().dataDir);
            String dataCanon = dataDir.getCanonicalPath();
            if (canonical.equals(dataCanon) || canonical.startsWith(dataCanon + File.separator)) {
                return true;
            }
        } catch (Exception e) {
            return true;
        }
        return false;
    }

    private boolean isInternalOrAuthUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;

        if (url.equals("about:blank") ||
            url.startsWith("blob:https://jeeventhiranv.github.io/") ||
            url.startsWith("ledgermate://")) {
            return true;
        }

        if (isTrustedAppOrigin(url)) {
            return true;
        }

        try {
            Uri uri = Uri.parse(url);
            String scheme = uri.getScheme();
            if (scheme == null || !scheme.equalsIgnoreCase("https")) {
                return false;
            }

            String host = uri.getHost();
            if (host == null) return false;
            String lowerHost = host.toLowerCase();
            String path = uri.getPath() != null ? uri.getPath() : "";

            // Supabase Auth OAuth endpoints only (never arbitrary third-party storage HTML)
            if (lowerHost.endsWith(".supabase.co") || lowerHost.endsWith(".supabase.in")) {
                return path.startsWith("/auth/v1");
            }

            // Google OAuth Sign-in endpoints only
            if (lowerHost.equals("accounts.google.com") ||
                lowerHost.endsWith(".accounts.google.com") ||
                lowerHost.matches("^accounts\\.google\\.[a-z.]{2,8}$") ||
                lowerHost.equals("oauth2.googleapis.com")) {
                return true;
            }

            // GitHub / Apple OAuth sign-in endpoints
            if (lowerHost.equals("github.com") && (path.startsWith("/login") || path.startsWith("/sessions"))) {
                return true;
            }
            if (lowerHost.equals("appleid.apple.com")) {
                return true;
            }
        } catch (Exception e) {
            return false;
        }

        return false;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private String resolveTargetUrl(String targetUrl) {
        if (targetUrl == null || targetUrl.trim().isEmpty()) return APP_URL;
        String trimmed = targetUrl.trim();
        if (trimmed.startsWith("./")) {
            return APP_URL + trimmed.substring(2);
        } else if (trimmed.startsWith("/")) {
            return APP_URL + trimmed.substring(1);
        } else if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            return trimmed;
        }
        return APP_URL + trimmed;
    }

    private String scrubSensitiveUrlParams(String input) {
        if (input == null || input.isEmpty()) return "";
        return input.replaceAll("(?i)(access_token|refresh_token|code|apikey|api_key|token|password|pin)=[^&\\s\"']+", "$1=[REDACTED]");
    }

    private void installCrashReporter() {
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try {
                String stack = scrubSensitiveUrlParams(android.util.Log.getStackTraceString(e));
                if (stack.length() > 4096) stack = stack.substring(0, 4096);
                getSharedPreferences(THEME_PREFS, Context.MODE_PRIVATE)
                        .edit()
                        .putString(KEY_CRASH_LOG, "[" + System.currentTimeMillis() + "] " + stack)
                        .commit();
            } catch (Throwable ignored) {}
            if (prev != null) prev.uncaughtException(t, e);
        });
    }

    private void handleSharedDocumentUri(Uri uri, String mimeHint) {
        if (uri == null) return;
        if ("file".equalsIgnoreCase(uri.getScheme()) && isUriInsideAppPrivateStorage(uri)) {
            return;
        }
        executorService.execute(() -> {
            try {
                String name = "shared_statement";
                try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (c != null && c.moveToFirst()) {
                        String n = c.getString(0);
                        if (n != null && !n.isEmpty()) name = n;
                    }
                } catch (Exception ignored) {}
                String mime = (mimeHint != null && !mimeHint.isEmpty()) ? mimeHint : getContentResolver().getType(uri);
                if (mime == null) mime = "application/pdf";

                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int read;
                long total = 0;
                final long MAX_BYTES = 8L * 1024L * 1024L;
                try (InputStream is = getContentResolver().openInputStream(uri)) {
                    if (is == null) return;
                    while ((read = is.read(buf)) != -1) {
                        total += read;
                        if (total > MAX_BYTES) return;
                        bos.write(buf, 0, read);
                    }
                }
                byte[] rawBytes = bos.toByteArray();
                bos.reset();
                JSONObject payload = new JSONObject();
                payload.put("name", name);
                payload.put("mimeType", mime);
                payload.put("base64", Base64.encodeToString(rawBytes, Base64.NO_WRAP));
                final String jsonArg = payload.toString();

                runOnUiThread(() -> {
                    if (webView != null && webView.getUrl() != null && webView.getUrl().contains("LedgerMate")) {
                        webView.evaluateJavascript("if (window.LM_handleSharedStatementFile) { window.LM_handleSharedStatementFile(" + jsonArg + "); }", null);
                    } else {
                        pendingSharedDocumentJson = jsonArg;
                    }
                });
            } catch (Throwable ignored) {}
        });
    }

    private void handleIntent(Intent intent) {
        if (intent == null) return;

        // Handle Android Share-Sheet (ACTION_SEND) & Open-With (content:// / file://) PDF/CSV/XLSX/JSON files
        String action = intent.getAction();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri streamUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (streamUri != null) {
                handleSharedDocumentUri(streamUri, intent.getType());
                return;
            }
        }
        Uri data = intent.getData();
        if (Intent.ACTION_VIEW.equals(action) && data != null &&
                ("content".equalsIgnoreCase(data.getScheme()) || "file".equalsIgnoreCase(data.getScheme()))) {
            handleSharedDocumentUri(data, intent.getType());
            return;
        }

        // Handle deep link / OAuth redirect URL from scheme or app link
        if (data != null) {
            String dataUrl = data.toString();
            boolean isOAuthRedirect = dataUrl.contains("access_token=")
                    || dataUrl.contains("code=")
                    || dataUrl.contains("refresh_token=")
                    || dataUrl.contains("oauth");
            if (dataUrl.startsWith("ledgermate://")) {
                if (isOAuthRedirect) {
                    dataUrl = dataUrl.replace("ledgermate://", APP_URL);
                } else {
                    String host = data.getHost() != null ? data.getHost() : "";
                    String query = data.getQuery() != null ? data.getQuery() : "";
                    if (!host.isEmpty() && !"app".equals(host)) {
                        dataUrl = APP_URL + "?route=" + Uri.encode(host) + (query.isEmpty() ? "" : "&" + query);
                    } else {
                        dataUrl = dataUrl.replace("ledgermate://", APP_URL);
                    }
                }
            }
            if (isInternalOrAuthUrl(dataUrl) && isTrustedAppOrigin(dataUrl)) {
                if (isOAuthRedirect || webView == null || webView.getUrl() == null) {
                    if (webView != null && (isOAuthRedirect || webView.getUrl() != null)) {
                        webView.loadUrl(dataUrl);
                    } else {
                        pendingDeepLinkRoute = dataUrl;
                    }
                } else {
                    final String warmUrl = dataUrl;
                    webView.post(() -> webView.evaluateJavascript(
                            "if (window.LM_DeepLink && typeof window.LM_DeepLink.navigate === 'function') { window.LM_DeepLink.navigate(" + JSONObject.quote(warmUrl) + "); } else { window.location.href = " + JSONObject.quote(warmUrl) + "; }",
                            null
                    ));
                }
                return;
            }
        }

        // Handle push / scheduled notification / shortcut / widget target URL (strictly same-origin APP_URL)
        if (intent.hasExtra("target_url")) {
            String rawTarget = intent.getStringExtra("target_url");
            if (rawTarget != null && !rawTarget.isEmpty()) {
                String resolved = resolveTargetUrl(rawTarget);
                if (!isTrustedAppOrigin(resolved)) {
                    return;
                }
                boolean isSeparatePage = rawTarget.contains("study/") || resolved.contains("/study/");
                if (!isSeparatePage && webView != null && webView.getUrl() != null
                        && isTrustedAppOrigin(webView.getUrl()) && !webView.getUrl().contains("/study/")) {
                    webView.post(() -> webView.evaluateJavascript(
                            "if (window.LM_DeepLink && typeof window.LM_DeepLink.navigate === 'function') { window.LM_DeepLink.navigate(" + JSONObject.quote(rawTarget) + "); } else { window.location.href = " + JSONObject.quote(resolved) + "; }",
                            null
                    ));
                } else if (isSeparatePage && webView != null && webView.getUrl() != null && isTrustedAppOrigin(webView.getUrl())) {
                    webView.post(() -> webView.loadUrl(resolved));
                } else {
                    pendingDeepLinkRoute = resolved;
                }
            }
        }
    }

    private void createNotificationChannel() {
        NotificationHelper.ensureChannels(this);
    }

    private void checkAndRequestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                requestNotificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
    }

    public void showNotification(String title, String message, String tag, String url) {
        NotificationHelper.dispatch(
                this,
                title,
                message,
                tag,
                url,
                "",
                "reminder",
                "high",
                true
        );
    }

    private void sendProgress(String callbackId, String status, int progress, String message) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("status", status);
            obj.put("progress", progress);
            obj.put("message", message);
            returnToJs(callbackId, obj.toString());
        } catch (Exception ignored) {}
    }

    private void sendError(String callbackId, String errorMsg) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("status", "error");
            obj.put("error", errorMsg);
            returnToJs(callbackId, obj.toString());
        } catch (Exception ignored) {}
    }

    @Override
    protected void onResume() {
        super.onResume();
        dispatchLifecycleEvent("resume");
        if (pendingInstallApk != null && pendingInstallApk.exists()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (getPackageManager().canRequestPackageInstalls()) {
                    File toInstall = pendingInstallApk;
                    String cbId = pendingInstallCallbackId;
                    pendingInstallApk = null;
                    pendingInstallCallbackId = null;
                    installApkFile(toInstall, cbId);
                }
            } else {
                File toInstall = pendingInstallApk;
                String cbId = pendingInstallCallbackId;
                pendingInstallApk = null;
                pendingInstallCallbackId = null;
                installApkFile(toInstall, cbId);
            }
        }
    }

    private void installApkFile(File apkFile, String callbackId) {
        try {
            if (apkFile == null || !apkFile.exists() || apkFile.length() < 100000) {
                sendError(callbackId, "Downloaded APK file not found or incomplete. Please re-download.");
                return;
            }

            // Verify package integrity & signing certificate match before launching installer
            int certFlags = PackageManager.GET_META_DATA;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                certFlags |= PackageManager.GET_SIGNING_CERTIFICATES;
            } else {
                certFlags |= PackageManager.GET_SIGNATURES;
            }
            PackageInfo archiveInfo = getPackageManager().getPackageArchiveInfo(apkFile.getAbsolutePath(), certFlags);
            if (archiveInfo == null || !hasMatchingSigningCertificate(archiveInfo)) {
                try { apkFile.delete(); } catch (Exception ignored) {}
                sendError(callbackId, "APK signature verification failed or archive corrupted. Please re-download.");
                return;
            }

            pendingInstallApk = apkFile;
            pendingInstallCallbackId = callbackId;

            // For Android 8.0+ (Oreo+), verify permission to install unknown apps
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (!getPackageManager().canRequestPackageInstalls()) {
                    Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                    permIntent.setData(Uri.parse("package:" + getPackageName()));
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(permIntent);
                    sendProgress(callbackId, "permission_required", 100, "Please enable 'Allow from this source' for LedgerMate, then return here to install.");
                    return;
                }
            }

            Uri apkUri = FileProvider.getUriForFile(
                    MainActivity.this,
                    getPackageName() + ".fileprovider",
                    apkFile
            );

            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            installIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
            installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);

            try {
                List<ResolveInfo> resolveInfoList = getPackageManager().queryIntentActivities(installIntent, PackageManager.MATCH_DEFAULT_ONLY);
                for (ResolveInfo resolveInfo : resolveInfoList) {
                    String packageName = resolveInfo.activityInfo.packageName;
                    grantUriPermission(packageName, apkUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                }
            } catch (Exception ignored) {}

            startActivity(installIntent);
            pendingInstallApk = null;
            pendingInstallCallbackId = null;
            sendProgress(callbackId, "complete", 100, "Installer launched successfully");
        } catch (Exception e) {
            sendError(callbackId, "Failed to launch package installer: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
        }
    }

    private String getFolderDisplayName(Uri treeUri) {
        try {
            DocumentFile dir = DocumentFile.fromTreeUri(this, treeUri);
            if (dir != null && dir.getName() != null && !dir.getName().isEmpty()) {
                return dir.getName();
            }
            String path = treeUri.getLastPathSegment();
            return path != null ? path : "Selected Folder";
        } catch (Exception e) {
            return "Selected Folder";
        }
    }

    private File resolvePhysicalDirectory(Uri treeUri) {
        if (treeUri == null) return null;
        try {
            if ("com.android.externalstorage.documents".equals(treeUri.getAuthority())) {
                String docId = DocumentsContract.getTreeDocumentId(treeUri);
                if (docId == null) {
                    docId = DocumentsContract.getDocumentId(treeUri);
                }
                if (docId != null) {
                    String[] split = docId.split(":", 2);
                    if (split.length == 2) {
                        String type = split[0];
                        String relativePath = split[1];
                        if ("primary".equalsIgnoreCase(type)) {
                            File f = new File(Environment.getExternalStorageDirectory(), relativePath);
                            if (f.exists() && f.isDirectory()) return f;
                            if (f.mkdirs()) return f;
                            return f;
                        } else {
                            File[] externalMediaDirs = ContextCompat.getExternalFilesDirs(this, null);
                            for (File dir : externalMediaDirs) {
                                if (dir != null) {
                                    String path = dir.getAbsolutePath();
                                    int index = path.indexOf("/Android/data");
                                    if (index > 0) {
                                        String root = path.substring(0, index);
                                        File candidate = new File(root, relativePath);
                                        if (candidate.exists() && candidate.isDirectory()) return candidate;
                                        if (candidate.mkdirs()) return candidate;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private int performBackupPruning(DocumentFile dir, int maxDays, int maxCount) {
        // Backups are never deleted; older backups are compressed and archived in Backups/
        return performBackupArchivingAndCompression(dir);
    }

    private int performBackupArchivingAndCompression(DocumentFile selectedDir) {
        int compressedCount = 0;
        try {
            if (selectedDir == null || !selectedDir.exists() || !selectedDir.isDirectory()) return 0;

            // 1. Locate or create dedicated "Backups" subfolder inside selectedDir
            DocumentFile backupFolder = selectedDir.findFile("backups");
            if (backupFolder == null) {
                backupFolder = selectedDir.findFile("Backups");
            }
            if (backupFolder == null) {
                backupFolder = selectedDir.createDirectory("Backups");
            }
            if (backupFolder == null) {
                backupFolder = selectedDir;
            }

            // 2. Identify all uncompressed JSON backup files in selectedDir root
            DocumentFile[] rootFiles = selectedDir.listFiles();
            List<DocumentFile> uncompressedBackups = new java.util.ArrayList<>();
            if (rootFiles != null) {
                for (DocumentFile f : rootFiles) {
                    if (f != null && f.isFile() && f.getName() != null &&
                            (f.getName().startsWith("LedgerMate_Backup_") || f.getName().startsWith("ledgermate_backup_")) &&
                            f.getName().endsWith(".json")) {
                        uncompressedBackups.add(f);
                    }
                }
            }

            // Sort descending by lastModified (newest first)
            if (uncompressedBackups.size() > 1) {
                uncompressedBackups.sort((a, b) -> Long.compare(b.lastModified(), a.lastModified()));
            }

            // Keep index 0 (the single newest backup) in selectedDir root uncompressed.
            // All older backups (index 1+) are compressed with GZIP into Backups/ folder.
            for (int i = 1; i < uncompressedBackups.size(); i++) {
                DocumentFile oldFile = uncompressedBackups.get(i);
                if (compressAndArchiveFile(oldFile, backupFolder)) {
                    compressedCount++;
                }
            }

            // 3. Scan inside backupFolder itself: compress any uncompressed .json files found there
            if (backupFolder != selectedDir) {
                DocumentFile[] subFiles = backupFolder.listFiles();
                if (subFiles != null) {
                    for (DocumentFile sf : subFiles) {
                        if (sf != null && sf.isFile() && sf.getName() != null &&
                                (sf.getName().startsWith("LedgerMate_Backup_") || sf.getName().startsWith("ledgermate_backup_")) &&
                                sf.getName().endsWith(".json")) {
                            if (compressAndArchiveFile(sf, backupFolder)) {
                                compressedCount++;
                            }
                        }
                    }
                }
            }

            android.util.Log.i("MainActivity", "Local backup archiving completed. Compressed & moved: " + compressedCount);
        } catch (Exception e) {
            android.util.Log.w("MainActivity", "Backup archiving error: " + e.getMessage());
        }
        return compressedCount;
    }

    private boolean compressAndArchiveFile(DocumentFile sourceFile, DocumentFile targetFolder) {
        if (sourceFile == null || !sourceFile.exists() || targetFolder == null || !targetFolder.exists()) return false;
        String origName = sourceFile.getName();
        if (origName == null || !origName.endsWith(".json")) return false;

        String gzName = origName + ".gz";

        // If compressed target already exists and has valid size, delete redundant uncompressed source
        DocumentFile existingGz = targetFolder.findFile(gzName);
        if (existingGz != null && existingGz.exists() && existingGz.length() > 0) {
            try {
                return sourceFile.delete();
            } catch (Exception ignored) {
                return false;
            }
        }

        DocumentFile gzFile = targetFolder.createFile("application/gzip", gzName);
        if (gzFile == null) {
            gzFile = targetFolder.createFile("application/octet-stream", gzName);
        }
        if (gzFile == null) return false;

        boolean success = false;
        try (InputStream in = new BufferedInputStream(getContentResolver().openInputStream(sourceFile.getUri()));
             OutputStream out = getContentResolver().openOutputStream(gzFile.getUri());
             GZIPOutputStream gzipOut = new GZIPOutputStream(new BufferedOutputStream(out))) {
            if (in == null || out == null) return false;

            byte[] buffer = new byte[8192];
            int len;
            while ((len = in.read(buffer)) > 0) {
                gzipOut.write(buffer, 0, len);
            }
            gzipOut.finish();
            gzipOut.flush();
            success = true;
        } catch (Exception e) {
            android.util.Log.w("MainActivity", "Failed to compress " + origName + ": " + e.getMessage());
            try { gzFile.delete(); } catch (Exception ignored) {}
            return false;
        }

        if (success && gzFile.length() > 0) {
            try {
                sourceFile.delete();
                return true;
            } catch (Exception e) {
                android.util.Log.w("MainActivity", "Could not remove source after compression: " + e.getMessage());
                return true;
            }
        } else {
            try { gzFile.delete(); } catch (Exception ignored) {}
            return false;
        }
    }

    private void returnToJs(String callbackId, String jsonPayload) {
        if (callbackId == null || callbackId.isEmpty() || jsonPayload == null) return;
        final String safeCallbackId = callbackId.replaceAll("[^a-zA-Z0-9_-]", "");
        if (safeCallbackId.isEmpty()) return;

        final String safeJsonArg;
        try {
            String trimmed = jsonPayload.trim();
            if (trimmed.startsWith("{")) {
                safeJsonArg = new JSONObject(trimmed).toString();
            } else if (trimmed.startsWith("[")) {
                safeJsonArg = new JSONArray(trimmed).toString();
            } else {
                safeJsonArg = JSONObject.quote(jsonPayload);
            }
        } catch (Exception e) {
            return;
        }

        runOnUiThread(() -> {
            if (webView != null) {
                String script = "if (window.LM_NativeBridgeCallbacks && typeof window.LM_NativeBridgeCallbacks['" + safeCallbackId + "'] === 'function') { " +
                        "try { window.LM_NativeBridgeCallbacks['" + safeCallbackId + "'](" + safeJsonArg + "); } catch(e) { console.error('Native callback error:', e); } }";
                webView.evaluateJavascript(script, null);
            }
        });
    }

    private boolean isPdfUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(url);
            String path = uri.getPath();
            if (path != null && path.toLowerCase().endsWith(".pdf")) {
                return true;
            }
            String lowerUrl = url.toLowerCase();
            return lowerUrl.contains(".pdf?") || lowerUrl.contains(".pdf#") || lowerUrl.endsWith(".pdf");
        } catch (Exception e) {
            return false;
        }
    }

    public void launchPdfViewerIntent(String url, String title) {
        if (url == null || url.trim().isEmpty()) return;
        final String trimmed = url.trim();
        Uri parsedUri = Uri.parse(trimmed);
        String scheme = parsedUri.getScheme() != null ? parsedUri.getScheme().toLowerCase() : "";
        if (!"https".equals(scheme) && !"http".equals(scheme) && !"content".equals(scheme) && !"file".equals(scheme)) {
            return;
        }
        if ("file".equals(scheme) && isUriInsideAppPrivateStorage(parsedUri)) {
            return;
        }
        executorService.execute(() -> {
            try {
                // If local file path or already a content URI
                if ("file".equals(scheme) || "content".equals(scheme)) {
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(parsedUri, "application/pdf");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(Intent.createChooser(intent, "Open PDF with"));
                    return;
                }

                // If remote HTTP/HTTPS PDF, download to cache/pdfs/ and open via FileProvider
                File pdfDir = new File(getCacheDir(), "pdfs");
                if (!pdfDir.exists()) pdfDir.mkdirs();

                String safeName = (title != null && !title.isEmpty())
                        ? title.replaceAll("[^a-zA-Z0-9._-]", "_")
                        : ("doc_" + System.currentTimeMillis());
                if (!safeName.toLowerCase().endsWith(".pdf")) safeName += ".pdf";

                File destFile = new File(pdfDir, safeName);
                if (!destFile.getCanonicalPath().startsWith(pdfDir.getCanonicalPath() + File.separator)) {
                    return;
                }

                URL u = new URL(trimmed);
                HttpURLConnection conn = (HttpURLConnection) u.openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(true);
                conn.connect();

                int responseCode = conn.getResponseCode();
                if (responseCode == HttpURLConnection.HTTP_OK) {
                    try (InputStream in = conn.getInputStream();
                         FileOutputStream out = new FileOutputStream(destFile)) {
                        byte[] buffer = new byte[8192];
                        int bytesRead;
                        while ((bytesRead = in.read(buffer)) != -1) {
                            out.write(buffer, 0, bytesRead);
                        }
                        out.flush();
                    }

                    runOnUiThread(() -> {
                        try {
                            Uri contentUri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", destFile);
                            Intent intent = new Intent(Intent.ACTION_VIEW);
                            intent.setDataAndType(contentUri, "application/pdf");
                            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(Intent.createChooser(intent, "Open PDF with"));
                        } catch (Exception e) {
                            try {
                                Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                startActivity(fallback);
                            } catch (Exception ignored) {}
                        }
                    });
                } else {
                    runOnUiThread(() -> {
                        try {
                            Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(fallback);
                        } catch (Exception ignored) {}
                    });
                }
            } catch (Exception e) {
                runOnUiThread(() -> {
                    try {
                        Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(fallback);
                    } catch (Exception ignored) {}
                });
            }
        });
    }

    private String fetchSingleStockQuote(String ticker) {
        try {
            String cleanTicker = ticker.trim();
            String queryTicker = cleanTicker;
            if (!queryTicker.startsWith("^") && !queryTicker.contains(".")) {
                queryTicker += ".NS";
            }

            String urlString = "https://query1.finance.yahoo.com/v8/finance/chart/" + Uri.encode(queryTicker) + "?interval=1d&range=5d";
            URL url = new URL(urlString);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36");
            conn.setRequestProperty("Accept", "application/json, text/plain, */*");
            conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");

            int code = conn.getResponseCode();
            if (code == 200) {
                BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
                reader.close();
                conn.disconnect();

                JSONObject root = new JSONObject(sb.toString());
                JSONObject chart = root.optJSONObject("chart");
                if (chart != null) {
                    JSONArray resultArray = chart.optJSONArray("result");
                    if (resultArray != null && resultArray.length() > 0) {
                        JSONObject item = resultArray.getJSONObject(0);
                        JSONObject meta = item.optJSONObject("meta");
                        if (meta != null) {
                            double price = meta.optDouble("regularMarketPrice", 0.0);
                            double prevClose = meta.optDouble("chartPreviousClose", meta.optDouble("previousClose", price));
                            double high = meta.optDouble("regularMarketDayHigh", 0.0);
                            double low = meta.optDouble("regularMarketDayLow", 0.0);

                            if (price <= 0) {
                                JSONObject indicators = item.optJSONObject("indicators");
                                if (indicators != null) {
                                    JSONArray quoteArray = indicators.optJSONArray("quote");
                                    if (quoteArray != null && quoteArray.length() > 0) {
                                        JSONArray closes = quoteArray.getJSONObject(0).optJSONArray("close");
                                        if (closes != null) {
                                            for (int i = closes.length() - 1; i >= 0; i--) {
                                                if (!closes.isNull(i)) {
                                                    price = closes.optDouble(i, 0.0);
                                                    if (price > 0) break;
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            if (price > 0) {
                                if (prevClose <= 0) prevClose = price;
                                double change = price - prevClose;
                                double changePct = (prevClose > 0) ? (change / prevClose) * 100.0 : 0.0;

                                JSONObject resultObj = new JSONObject();
                                resultObj.put("symbol", cleanTicker);
                                resultObj.put("ticker", queryTicker);
                                resultObj.put("price", Math.round(price * 100.0) / 100.0);
                                resultObj.put("previous_close", Math.round(prevClose * 100.0) / 100.0);
                                resultObj.put("change", Math.round(change * 100.0) / 100.0);
                                resultObj.put("change_percent", Math.round(changePct * 100.0) / 100.0);
                                resultObj.put("day_high", Math.round(high * 100.0) / 100.0);
                                resultObj.put("day_low", Math.round(low * 100.0) / 100.0);
                                resultObj.put("currency", meta.optString("currency", "INR"));
                                resultObj.put("timestamp", System.currentTimeMillis());
                                resultObj.put("isLive", true);
                                return resultObj.toString();
                            }
                        }
                    }
                }
            }
            conn.disconnect();
        } catch (Exception ignored) {}
        return null;
    }

    private JSONObject fetchGoldAndSilverRatesNative(String city) {
        JSONObject result = new JSONObject();
        try {
            String targetCity = (city != null && !city.isEmpty()) ? city.toLowerCase().trim() : "chennai";
            double cityGoldDiff = 30.0; // default Chennai
            double citySilverDiff = 0.50;

            if ("mumbai".equals(targetCity)) {
                cityGoldDiff = 0.0;
                citySilverDiff = 0.0;
            } else if ("delhi".equals(targetCity)) {
                cityGoldDiff = 15.0;
                citySilverDiff = 0.30;
            } else if ("bengaluru".equals(targetCity)) {
                cityGoldDiff = 20.0;
                citySilverDiff = 0.40;
            } else if ("hyderabad".equals(targetCity)) {
                cityGoldDiff = 20.0;
                citySilverDiff = 0.40;
            } else if ("kolkata".equals(targetCity)) {
                cityGoldDiff = -10.0;
                citySilverDiff = -0.20;
            } else if ("ahmedabad".equals(targetCity)) {
                cityGoldDiff = 10.0;
                citySilverDiff = 0.20;
            } else if ("pune".equals(targetCity)) {
                cityGoldDiff = 5.0;
                citySilverDiff = 0.10;
            } else if ("jaipur".equals(targetCity)) {
                cityGoldDiff = 15.0;
                citySilverDiff = 0.30;
            } else if ("kochi".equals(targetCity) || "kerala".equals(targetCity)) {
                cityGoldDiff = 25.0;
                citySilverDiff = 0.45;
            }

            double spotGoldInrPerGram = 0.0;
            double spotSilverInrPerGram = 0.0;
            String sourceName = "Live Bullion Feeds";

            // Tier 1: Fawazahmed Currency API via jsdelivr (Direct XAU/INR & XAG/INR)
            try {
                URL xauUrl = new URL("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xau.json");
                HttpURLConnection xConn = (HttpURLConnection) xauUrl.openConnection();
                xConn.setConnectTimeout(4000);
                xConn.setReadTimeout(4000);
                xConn.setRequestProperty("User-Agent", "Mozilla/5.0 LedgerMate/1.0");
                if (xConn.getResponseCode() == 200) {
                    BufferedReader xReader = new BufferedReader(new InputStreamReader(xConn.getInputStream()));
                    StringBuilder xSb = new StringBuilder();
                    String xLine;
                    while ((xLine = xReader.readLine()) != null) xSb.append(xLine);
                    xReader.close();
                    JSONObject xObj = new JSONObject(xSb.toString());
                    JSONObject xauSub = xObj.optJSONObject("xau");
                    if (xauSub != null && xauSub.has("inr")) {
                        double inrPerOz = xauSub.getDouble("inr");
                        if (inrPerOz > 100000) {
                            spotGoldInrPerGram = inrPerOz / 31.1034768;
                            sourceName = "Global Bullion Spot (XAU/INR)";
                        }
                    }
                }
                xConn.disconnect();
            } catch (Exception ignored) {}

            try {
                URL xagUrl = new URL("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xag.json");
                HttpURLConnection agConn = (HttpURLConnection) xagUrl.openConnection();
                agConn.setConnectTimeout(4000);
                agConn.setReadTimeout(4000);
                agConn.setRequestProperty("User-Agent", "Mozilla/5.0 LedgerMate/1.0");
                if (agConn.getResponseCode() == 200) {
                    BufferedReader agReader = new BufferedReader(new InputStreamReader(agConn.getInputStream()));
                    StringBuilder agSb = new StringBuilder();
                    String agLine;
                    while ((agLine = agReader.readLine()) != null) agSb.append(agLine);
                    agReader.close();
                    JSONObject agObj = new JSONObject(agSb.toString());
                    JSONObject xagSub = agObj.optJSONObject("xag");
                    if (xagSub != null && xagSub.has("inr")) {
                        double agInrPerOz = xagSub.getDouble("inr");
                        if (agInrPerOz > 1000) {
                            spotSilverInrPerGram = agInrPerOz / 31.1034768;
                        }
                    }
                }
                agConn.disconnect();
            } catch (Exception ignored) {}

            // Tier 2: Cloudflare Pages Mirror
            if (spotGoldInrPerGram == 0.0) {
                try {
                    URL mUrl = new URL("https://latest.currency-api.pages.dev/v1/currencies/xau.json");
                    HttpURLConnection mConn = (HttpURLConnection) mUrl.openConnection();
                    mConn.setConnectTimeout(4000);
                    mConn.setReadTimeout(4000);
                    mConn.setRequestProperty("User-Agent", "Mozilla/5.0 LedgerMate/1.0");
                    if (mConn.getResponseCode() == 200) {
                        BufferedReader mReader = new BufferedReader(new InputStreamReader(mConn.getInputStream()));
                        StringBuilder mSb = new StringBuilder();
                        String mLine;
                        while ((mLine = mReader.readLine()) != null) mSb.append(mLine);
                        mReader.close();
                        JSONObject mObj = new JSONObject(mSb.toString());
                        JSONObject xauSub = mObj.optJSONObject("xau");
                        if (xauSub != null && xauSub.has("inr")) {
                            double inrPerOz = xauSub.getDouble("inr");
                            if (inrPerOz > 100000) {
                                spotGoldInrPerGram = inrPerOz / 31.1034768;
                                sourceName = "Cloudflare Bullion Mirror";
                            }
                        }
                    }
                    mConn.disconnect();
                } catch (Exception ignored) {}
            }

            // Tier 3: Binance PAXG/USDT + ER-API live FX USD/INR
            if (spotGoldInrPerGram == 0.0) {
                double usdInr = 96.4;
                try {
                    URL erUrl = new URL("https://open.er-api.com/v6/latest/USD");
                    HttpURLConnection erConn = (HttpURLConnection) erUrl.openConnection();
                    erConn.setConnectTimeout(4000);
                    erConn.setReadTimeout(4000);
                    erConn.setRequestProperty("User-Agent", "LedgerMate/1.0");
                    if (erConn.getResponseCode() == 200) {
                        BufferedReader erReader = new BufferedReader(new InputStreamReader(erConn.getInputStream()));
                        StringBuilder erSb = new StringBuilder();
                        String erLine;
                        while ((erLine = erReader.readLine()) != null) erSb.append(erLine);
                        erReader.close();
                        JSONObject erObj = new JSONObject(erSb.toString());
                        JSONObject erRates = erObj.optJSONObject("rates");
                        if (erRates != null && erRates.has("INR")) {
                            usdInr = erRates.getDouble("INR");
                        }
                    }
                    erConn.disconnect();
                } catch (Exception ignored) {}

                try {
                    URL binanceUrl = new URL("https://api.binance.com/api/v3/ticker/price?symbol=PAXGUSDT");
                    HttpURLConnection bConn = (HttpURLConnection) binanceUrl.openConnection();
                    bConn.setConnectTimeout(4000);
                    bConn.setReadTimeout(4000);
                    bConn.setRequestProperty("User-Agent", "Mozilla/5.0");
                    if (bConn.getResponseCode() == 200) {
                        BufferedReader bReader = new BufferedReader(new InputStreamReader(bConn.getInputStream()));
                        StringBuilder bSb = new StringBuilder();
                        String bLine;
                        while ((bLine = bReader.readLine()) != null) bSb.append(bLine);
                        bReader.close();
                        JSONObject bObj = new JSONObject(bSb.toString());
                        if (bObj.has("price")) {
                            double p = bObj.getDouble("price");
                            if (p > 2000 && p < 8000) {
                                spotGoldInrPerGram = (p * usdInr) / 31.1034768;
                                sourceName = "Binance Spot (PAXG) & FX";
                            }
                        }
                    }
                    bConn.disconnect();
                } catch (Exception ignored) {}
            }

            // Tier 4: Fallback dynamic benchmarks
            if (spotGoldInrPerGram < 5000.0) {
                spotGoldInrPerGram = 12906.20;
                sourceName = "Market Benchmark Base";
            }
            if (spotSilverInrPerGram < 50.0) {
                spotSilverInrPerGram = 189.06;
            }

            // Indian retail market calculation (~10.85% landed multiplier over spot XAU/INR)
            double rate24k = Math.round(spotGoldInrPerGram * 1.1085) + cityGoldDiff;
            double rate22k = Math.round(rate24k * (22.0 / 24.0));
            double rate18k = Math.round(rate24k * (18.0 / 24.0));
            double silverPerGram = Math.round((spotSilverInrPerGram * 1.096 + citySilverDiff) * 100.0) / 100.0;

            JSONObject ratesObj = new JSONObject();

            JSONObject g24 = new JSONObject();
            g24.put("carat", "24K");
            g24.put("today", "₹" + String.format("%,d", (long) rate24k));
            g24.put("today_num", rate24k);
            g24.put("yesterday", "₹" + String.format("%,d", (long) (rate24k - 30)));
            g24.put("yesterday_num", rate24k - 30);
            g24.put("change", "+₹30");
            ratesObj.put("gold24", g24);

            JSONObject g22 = new JSONObject();
            g22.put("carat", "22K");
            g22.put("today", "₹" + String.format("%,d", (long) rate22k));
            g22.put("today_num", rate22k);
            g22.put("yesterday", "₹" + String.format("%,d", (long) (rate22k - 28)));
            g22.put("yesterday_num", rate22k - 28);
            g22.put("change", "+₹28");
            ratesObj.put("gold22", g22);

            JSONObject g18 = new JSONObject();
            g18.put("carat", "18K");
            g18.put("today", "₹" + String.format("%,d", (long) rate18k));
            g18.put("today_num", rate18k);
            g18.put("yesterday", "₹" + String.format("%,d", (long) (rate18k - 22)));
            g18.put("yesterday_num", rate18k - 22);
            g18.put("change", "+₹22");
            ratesObj.put("gold18", g18);

            JSONObject silv = new JSONObject();
            silv.put("today", "₹" + String.format("%.2f", silverPerGram));
            silv.put("today_num", silverPerGram);
            silv.put("yesterday", "₹" + String.format("%.2f", silverPerGram - 0.50));
            silv.put("change", "+₹0.50");
            ratesObj.put("silver", silv);

            result.put("status", "success");
            result.put("city", targetCity);
            result.put("source", sourceName);
            result.put("timestamp", System.currentTimeMillis());
            result.put("rates", ratesObj);
            return result;
        } catch (Exception e) {
            try {
                result.put("status", "error");
                result.put("message", e.getMessage());
            } catch (Exception ignored) {}
        }
        return result;
    }

    public class AndroidBridge {
        @JavascriptInterface
        public void setScreenSecurityEnabled(final boolean enable) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return;
            try {
                getSharedPreferences(THEME_PREFS, Context.MODE_PRIVATE)
                        .edit()
                        .putBoolean(KEY_SCREEN_SECURE, enable)
                        .apply();
            } catch (Exception ignored) {}
            runOnUiThread(() -> {
                try {
                    if (enable) {
                        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
                    } else {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public boolean isScreenSecuritySupported() {
            return true;
        }

        @JavascriptInterface
        public void syncRemindersToNative(String duesJson) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return;
            if (duesJson == null || duesJson.isEmpty()) return;
            executorService.execute(() -> {
                try {
                    if (duesJson.equals(lastSyncedDuesPayload)) return;
                    lastSyncedDuesPayload = duesJson;
                    SharedPreferences prefs = getSharedPreferences(BackgroundReminderWorker.PREFS_NAME, Context.MODE_PRIVATE);
                    prefs.edit().putString(BackgroundReminderWorker.KEY_DUES_PAYLOAD, duesJson).apply();
                    NotificationScheduler.rescheduleAll(MainActivity.this);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void showNativeNotification(String title, String message, String tag, String url) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return;
            runOnUiThread(() -> showNotification(title, message, tag, url));
        }

        @JavascriptInterface
        public String consumePendingNativeActions() {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return "[]";
            try {
                SharedPreferences prefs = getSharedPreferences(NotificationScheduler.PREFS_NAME, Context.MODE_PRIVATE);
                String pending = prefs.getString(NotificationScheduler.KEY_PENDING_ACTIONS, "[]");
                if (pending != null && !pending.equals("[]")) {
                    prefs.edit().putString(NotificationScheduler.KEY_PENDING_ACTIONS, "[]").apply();
                }
                return pending != null ? pending : "[]";
            } catch (Exception e) {
                return "[]";
            }
        }

        @JavascriptInterface
        public String getNotificationDiagnostics() {
            try {
                SharedPreferences prefs = getSharedPreferences(NotificationScheduler.PREFS_NAME, Context.MODE_PRIVATE);
                boolean postGranted = NotificationHelper.hasPostPermission(MainActivity.this);
                boolean exactAlarmAllowed = NotificationScheduler.canScheduleExactAlarms(MainActivity.this);
                boolean batteryIgnored = true;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                    batteryIgnored = pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
                }
                int scheduledCount = prefs.getInt(NotificationScheduler.KEY_LAST_SCHEDULE_COUNT, 0);
                long lastSyncAt = prefs.getLong(NotificationScheduler.KEY_LAST_SYNC_AT, 0L);

                JSONObject res = new JSONObject();
                res.put("postNotificationsGranted", postGranted);
                res.put("exactAlarmAllowed", exactAlarmAllowed);
                res.put("batteryOptimizationIgnored", batteryIgnored);
                res.put("scheduledExactAlarms", scheduledCount);
                res.put("lastSyncAt", lastSyncAt);
                res.put("sdkInt", Build.VERSION.SDK_INT);
                return res.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void openExactAlarmSettings() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                        i.setData(Uri.parse("package:" + getPackageName()));
                        startActivity(i);
                    }
                } catch (Exception ignored) {
                    openAppNotificationSettings();
                }
            });
        }

        @JavascriptInterface
        public void openBatteryOptimizationSettings() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                        i.setData(Uri.parse("package:" + getPackageName()));
                        startActivity(i);
                    }
                } catch (Exception ignored) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                        startActivity(fallback);
                    } catch (Exception ignored2) {}
                }
            });
        }

        @JavascriptInterface
        public void openAppNotificationSettings() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        i.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                        i.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    } else {
                        i.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        i.setData(Uri.parse("package:" + getPackageName()));
                    }
                    startActivity(i);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void scheduleTestNotification(int delaySeconds, String title, String body, String routeUrl) {
            try {
                int sec = Math.max(1, Math.min(300, delaySeconds));
                long triggerAt = System.currentTimeMillis() + (sec * 1000L);
                String safeTitle = (title != null && !title.isEmpty()) ? title : "LedgerMate Test Alert";
                String safeBody = (body != null && !body.isEmpty()) ? body : "Tap to test exact deep-link screen routing.";
                String safeRoute = (routeUrl != null && !routeUrl.isEmpty()) ? routeUrl : "./?route=notifications";
                int reqCode = 890000 + (int) (System.currentTimeMillis() % 9000);
                PendingIntent pi = NotificationScheduler.buildExactAlarmPendingIntent(
                        MainActivity.this,
                        reqCode,
                        safeTitle,
                        safeBody,
                        "lm-test-" + System.currentTimeMillis(),
                        safeRoute,
                        "",
                        "reminder",
                        "high",
                        "none"
                );
                NotificationScheduler.scheduleExactTrigger(MainActivity.this, triggerAt, reqCode, pi);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public boolean isNativeApp() {
            return true;
        }

        @JavascriptInterface
        public void notifyAppReady() {
            mainHandler.post(MainActivity.this::dismissNativeSplash);
        }

        @JavascriptInterface
        public void setPullRefreshComplete() {
            mainHandler.post(() -> {
                if (swipeRefreshLayout != null && swipeRefreshLayout.isRefreshing()) {
                    swipeRefreshLayout.setRefreshing(false);
                }
            });
        }

        @JavascriptInterface
        public void setPullRefreshLocked(boolean locked) {
            modalOrPopupOpen = locked;
            mainHandler.post(() -> {
                if (swipeRefreshLayout != null) {
                    if (locked && swipeRefreshLayout.isRefreshing()) {
                        swipeRefreshLayout.setRefreshing(false);
                    }
                    swipeRefreshLayout.setEnabled(!locked);
                }
            });
        }

        @JavascriptInterface
        public void setTouchInScrollableContainer(boolean inScrollable) {
            touchInsideScrollable = inScrollable;
        }

        @JavascriptInterface
        public void flushCookies() {
            executorService.execute(() -> {
                try {
                    CookieManager.getInstance().flush();
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void setSystemBarTheme(boolean isDark) {
            mainHandler.post(() -> applySystemBarTheme(isDark));
        }

        @JavascriptInterface
        public boolean isNativeMarketSupported() {
            return true;
        }

        @JavascriptInterface
        public void fetchStockQuotes(String symbolsJson, String callbackId) {
            executorService.execute(() -> {
                try {
                    JSONArray symbolsArray = new JSONArray(symbolsJson);
                    JSONObject quotesMap = new JSONObject();
                    for (int i = 0; i < symbolsArray.length(); i++) {
                        String symbol = symbolsArray.getString(i);
                        String quoteJson = fetchSingleStockQuote(symbol);
                        if (quoteJson != null) {
                            quotesMap.put(symbol, new JSONObject(quoteJson));
                        }
                    }
                    JSONObject response = new JSONObject();
                    response.put("status", "success");
                    response.put("quotes", quotesMap);
                    response.put("timestamp", System.currentTimeMillis());
                    returnToJs(callbackId, response.toString());
                } catch (Exception e) {
                    try {
                        JSONObject err = new JSONObject();
                        err.put("status", "error");
                        err.put("error", e.getMessage());
                        returnToJs(callbackId, err.toString());
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void fetchGoldRates(String city, String callbackId) {
            executorService.execute(() -> {
                try {
                    JSONObject goldData = fetchGoldAndSilverRatesNative(city);
                    returnToJs(callbackId, goldData.toString());
                } catch (Exception e) {
                    try {
                        JSONObject err = new JSONObject();
                        err.put("status", "error");
                        err.put("error", e.getMessage());
                        returnToJs(callbackId, err.toString());
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public String getAppVersion() {
            try {
                PackageManager pm = getPackageManager();
                PackageInfo pInfo = pm.getPackageInfo(getPackageName(), 0);
                long versionCode = 1;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    versionCode = pInfo.getLongVersionCode();
                } else {
                    versionCode = pInfo.versionCode;
                }
                JSONObject obj = new JSONObject();
                obj.put("versionCode", versionCode);
                obj.put("versionName", pInfo.versionName != null ? pInfo.versionName : "1.0.0");
                obj.put("packageName", getPackageName());
                return obj.toString();
            } catch (Exception e) {
                return "{\"versionCode\":1,\"versionName\":\"1.0.0\"}";
            }
        }

        @JavascriptInterface
        public String getDeviceTelemetry() {
            try {
                ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
                boolean lowRam = am != null && am.isLowRamDevice();
                JSONObject info = new JSONObject();
                info.put("sdkInt", Build.VERSION.SDK_INT);
                info.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
                info.put("model", Build.MODEL != null ? Build.MODEL : "");
                info.put("isLowRamDevice", lowRam);
                info.put("versionCode", getInstalledVersionCode());
                info.put("isNetworkOnline", isNetworkAvailable());
                return info.toString();
            } catch (Exception e) {
                return "{\"isLowRamDevice\":false,\"isNetworkOnline\":true}";
            }
        }

        @JavascriptInterface
        public String fetchLatestReleaseMeta() {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return null;
            try {
                String currentUrl = "https://github.com/JeeventhiranV/LedgerMate/releases/download/latest/version.json";
                HttpURLConnection conn = null;
                int code = -1;
                int redirects = 0;
                while (redirects < 6) {
                    if (!isTrustedApkUrl(currentUrl)) return null;
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(5000);
                    conn.setReadTimeout(5000);
                    conn.setRequestProperty("User-Agent", "LedgerMate-Android/" + getInstalledVersionCode());
                    code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String newUrl = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (newUrl == null || newUrl.isEmpty()) return null;
                        currentUrl = newUrl;
                        redirects++;
                    } else {
                        break;
                    }
                }

                if (conn != null && code == 200) {
                    BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                    reader.close();
                    conn.disconnect();
                    return new JSONObject(sb.toString()).toString();
                }
                if (conn != null) conn.disconnect();
            } catch (Exception ignored) {}
            return null;
        }

        @JavascriptInterface
        public void fetchLatestReleaseMetaAsync(String callbackId) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) {
                sendError(callbackId, "Untrusted origin");
                return;
            }
            executorService.execute(() -> {
                String meta = fetchLatestReleaseMeta();
                if (meta != null && !meta.isEmpty()) {
                    returnToJs(callbackId, meta);
                } else {
                    sendError(callbackId, "Failed to fetch release metadata");
                }
            });
        }

        private boolean isTrustedApkUrl(String rawUrl) {
            if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
            try {
                Uri u = Uri.parse(rawUrl.trim());
                if (!"https".equalsIgnoreCase(u.getScheme())) return false;
                String h = u.getHost();
                if (h == null) return false;
                String lh = h.toLowerCase();
                return lh.equals("github.com")
                    || lh.equals("jeeventhiranv.github.io")
                    || lh.equals("objects.githubusercontent.com")
                    || lh.equals("release-assets.githubusercontent.com")
                    || lh.equals("raw.githubusercontent.com");
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void downloadAndInstallApk(String apkUrl, String callbackId) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) {
                sendError(callbackId, "Untrusted origin");
                return;
            }
            executorService.execute(() -> {
                HttpURLConnection conn = null;
                InputStream input = null;
                FileOutputStream output = null;
                File tempApkFile = null;
                try {
                    if (!isTrustedApkUrl(apkUrl)) {
                        sendError(callbackId, "Untrusted APK update source blocked");
                        return;
                    }
                    sendProgress(callbackId, "downloading", 0, "Connecting to update server...");
                    String currentUrl = apkUrl;
                    int redirectCount = 0;
                    final int MAX_REDIRECTS = 6;

                    while (redirectCount < MAX_REDIRECTS) {
                        if (!isTrustedApkUrl(currentUrl)) {
                            sendError(callbackId, "Untrusted APK redirect target blocked");
                            return;
                        }
                        URL url = new URL(currentUrl);
                        conn = (HttpURLConnection) url.openConnection();
                        conn.setRequestMethod("GET");
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(20000);
                        conn.setReadTimeout(30000);
                        conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Android; Mobile; LedgerMate-AppUpdater/1.0)");
                        conn.setRequestProperty("Accept", "*/*");

                        int responseCode = conn.getResponseCode();
                        if (responseCode == HttpURLConnection.HTTP_MOVED_TEMP ||
                            responseCode == HttpURLConnection.HTTP_MOVED_PERM ||
                            responseCode == HttpURLConnection.HTTP_SEE_OTHER ||
                            responseCode == 307 || responseCode == 308) {
                            String location = conn.getHeaderField("Location");
                            if (location == null || location.trim().isEmpty()) {
                                break;
                            }
                            conn.disconnect();
                            currentUrl = location;
                            redirectCount++;
                        } else {
                            break;
                        }
                    }

                    if (conn != null && conn.getResponseCode() == HttpURLConnection.HTTP_NOT_FOUND && !currentUrl.contains("app-release.apk")) {
                        conn.disconnect();
                        currentUrl = "https://github.com/JeeventhiranV/LedgerMate/releases/download/latest/app-release.apk";
                        redirectCount = 0;
                        while (redirectCount < MAX_REDIRECTS) {
                            if (!isTrustedApkUrl(currentUrl)) {
                                sendError(callbackId, "Untrusted APK fallback redirect blocked");
                                return;
                            }
                            URL fallbackUrl = new URL(currentUrl);
                            conn = (HttpURLConnection) fallbackUrl.openConnection();
                            conn.setRequestMethod("GET");
                            conn.setInstanceFollowRedirects(false);
                            conn.setConnectTimeout(20000);
                            conn.setReadTimeout(30000);
                            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Android; Mobile; LedgerMate-AppUpdater/1.0)");
                            conn.setRequestProperty("Accept", "*/*");

                            int responseCode = conn.getResponseCode();
                            if (responseCode == HttpURLConnection.HTTP_MOVED_TEMP ||
                                responseCode == HttpURLConnection.HTTP_MOVED_PERM ||
                                responseCode == HttpURLConnection.HTTP_SEE_OTHER ||
                                responseCode == 307 || responseCode == 308) {
                                String location = conn.getHeaderField("Location");
                                if (location == null || location.trim().isEmpty()) {
                                    break;
                                }
                                conn.disconnect();
                                currentUrl = location;
                                redirectCount++;
                            } else {
                                break;
                            }
                        }
                    }

                    if (conn == null || conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                        int code = conn != null ? conn.getResponseCode() : -1;
                        sendError(callbackId, "Server returned HTTP " + code + " while downloading update");
                        if (conn != null) conn.disconnect();
                        return;
                    }

                    int fileLength = conn.getContentLength();
                    File updateDir = new File(getCacheDir(), "updates");
                    if (!updateDir.exists()) {
                        updateDir.mkdirs();
                    }

                    // Clean up any stale APK files before starting new download
                    File[] existingFiles = updateDir.listFiles();
                    if (existingFiles != null) {
                        for (File f : existingFiles) {
                            try { f.delete(); } catch (Exception ignored) {}
                        }
                    }

                    tempApkFile = new File(updateDir, "LedgerMate-update.apk.tmp");
                    if (tempApkFile.exists()) {
                        tempApkFile.delete();
                    }

                    input = conn.getInputStream();
                    output = new FileOutputStream(tempApkFile);

                    byte[] data = new byte[16384];
                    long total = 0;
                    int count;
                    long lastProgressUpdate = 0;

                    while ((count = input.read(data)) != -1) {
                        total += count;
                        output.write(data, 0, count);
                        if (fileLength > 0) {
                            int percent = (int) ((total * 100) / fileLength);
                            long now = System.currentTimeMillis();
                            if (now - lastProgressUpdate > 250 || percent == 100) {
                                lastProgressUpdate = now;
                                sendProgress(callbackId, "downloading", percent, "Downloading: " + percent + "% (" + (total / 1024) + " KB)");
                            }
                        }
                    }

                    output.flush();
                    output.close();
                    output = null;
                    input.close();
                    input = null;
                    conn.disconnect();
                    conn = null;

                    // Verify size and completeness
                    if (fileLength > 0 && total < fileLength) {
                        if (tempApkFile.exists()) tempApkFile.delete();
                        sendError(callbackId, "Download incomplete (" + total + " / " + fileLength + " bytes). Please retry.");
                        return;
                    }

                    if (total < 100000) {
                        if (tempApkFile.exists()) tempApkFile.delete();
                        sendError(callbackId, "Downloaded package file is too small or invalid. Please retry.");
                        return;
                    }

                    // Verify valid APK package archive & signing certificate match
                    int pkgFlags = PackageManager.GET_META_DATA;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        pkgFlags |= PackageManager.GET_SIGNING_CERTIFICATES;
                    } else {
                        pkgFlags |= PackageManager.GET_SIGNATURES;
                    }
                    PackageInfo archiveInfo = getPackageManager().getPackageArchiveInfo(tempApkFile.getAbsolutePath(), pkgFlags);
                    if (archiveInfo == null || !hasMatchingSigningCertificate(archiveInfo)) {
                        if (tempApkFile.exists()) tempApkFile.delete();
                        sendError(callbackId, "APK signature verification failed or archive corrupted. Update aborted.");
                        return;
                    }

                    long archiveVersion = getArchiveVersionCode(archiveInfo);
                    long installedVersion = getInstalledVersionCode();
                    if (archiveVersion <= installedVersion) {
                        if (tempApkFile.exists()) tempApkFile.delete();
                        sendError(callbackId, "Downloaded package version (" + archiveVersion + ") is not newer than installed version (" + installedVersion + ").");
                        return;
                    }

                    File targetApkFile = new File(updateDir, "LedgerMate-update.apk");
                    if (targetApkFile.exists()) {
                        targetApkFile.delete();
                    }

                    if (!tempApkFile.renameTo(targetApkFile)) {
                        targetApkFile = tempApkFile;
                    }

                    final File finalApkFile = targetApkFile;

                    // Trigger Android Package Installer
                    runOnUiThread(() -> installApkFile(finalApkFile, callbackId));

                } catch (Exception e) {
                    if (tempApkFile != null && tempApkFile.exists()) {
                        try { tempApkFile.delete(); } catch (Exception ignored) {}
                    }
                    sendError(callbackId, "Download error: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
                } finally {
                    try { if (output != null) output.close(); } catch (Exception ignored) {}
                    try { if (input != null) input.close(); } catch (Exception ignored) {}
                    try { if (conn != null) conn.disconnect(); } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public boolean canInstallApk() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                return getPackageManager().canRequestPackageInstalls();
            }
            return true;
        }

        @JavascriptInterface
        public void requestInstallPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                permIntent.setData(Uri.parse("package:" + getPackageName()));
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(permIntent);
            }
        }

        @JavascriptInterface
        public boolean hasDownloadedUpdate() {
            return hasDownloadedUpdateForVersion(0);
        }

        @JavascriptInterface
        public boolean hasDownloadedUpdateForVersion(long targetVersionCode) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return false;
            try {
                File updateDir = new File(getCacheDir(), "updates");
                File apkFile = new File(updateDir, "LedgerMate-update.apk");
                if (!apkFile.exists() || apkFile.length() < 100000) return false;
                int pkgFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        ? PackageManager.GET_SIGNING_CERTIFICATES
                        : PackageManager.GET_SIGNATURES;
                PackageInfo archiveInfo = getPackageManager().getPackageArchiveInfo(apkFile.getAbsolutePath(), pkgFlags);
                if (archiveInfo == null || !hasMatchingSigningCertificate(archiveInfo)) {
                    try { apkFile.delete(); } catch (Exception ignored) {}
                    return false;
                }
                long archiveCode = getArchiveVersionCode(archiveInfo);
                long installedCode = getInstalledVersionCode();
                
                // If the cached APK is older than or equal to what is currently running, purge it
                if (archiveCode <= installedCode) {
                    try { apkFile.delete(); } catch (Exception ignored) {}
                    return false;
                }
                
                // If a specific target version was requested, verify it meets or exceeds target
                if (targetVersionCode > 0 && archiveCode < targetVersionCode) {
                    try { apkFile.delete(); } catch (Exception ignored) {}
                    return false;
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void installPendingUpdate(String callbackId) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) {
                sendError(callbackId, "Untrusted origin");
                return;
            }
            try {
                File updateDir = new File(getCacheDir(), "updates");
                File apkFile = new File(updateDir, "LedgerMate-update.apk");
                if (apkFile.exists() && apkFile.length() > 100000) {
                    int pkgFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                            ? PackageManager.GET_SIGNING_CERTIFICATES
                            : PackageManager.GET_SIGNATURES;
                    PackageInfo archiveInfo = getPackageManager().getPackageArchiveInfo(apkFile.getAbsolutePath(), pkgFlags);
                    if (archiveInfo != null && hasMatchingSigningCertificate(archiveInfo)) {
                        long archiveCode = getArchiveVersionCode(archiveInfo);
                        long installedCode = getInstalledVersionCode();
                        if (archiveCode > installedCode) {
                            runOnUiThread(() -> installApkFile(apkFile, callbackId));
                            return;
                        } else {
                            try { apkFile.delete(); } catch (Exception ignored) {}
                        }
                    } else {
                        try { apkFile.delete(); } catch (Exception ignored) {}
                    }
                }
            } catch (Exception ignored) {}
            sendError(callbackId, "No newer valid update package found on disk. Please download the latest update.");
        }

        @JavascriptInterface
        public void selectBackupFolder(String callbackId) {
            runOnUiThread(() -> {
                try {
                    pendingFolderType = "backup";
                    pendingFolderCallbackId = callbackId;
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                    folderPickerLauncher.launch(intent);
                } catch (Exception e) {
                    sendError(callbackId, "Cannot open folder picker: " + e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void selectMediaFolder(String callbackId) {
            runOnUiThread(() -> {
                try {
                    pendingFolderType = "media";
                    pendingFolderCallbackId = callbackId;
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                    folderPickerLauncher.launch(intent);
                } catch (Exception e) {
                    sendError(callbackId, "Cannot open media folder picker: " + e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void getBackupFolder(String callbackId) {
            executorService.execute(() -> {
                try {
                    SharedPreferences prefs = getSharedPreferences("ledgermate_backup_prefs", Context.MODE_PRIVATE);
                    String uri = prefs.getString("backup_folder_uri", null);
                    String name = prefs.getString("backup_folder_name", null);
                    JSONObject resp = new JSONObject();
                    if (uri != null && !uri.isEmpty()) {
                        resp.put("status", "success");
                        resp.put("configured", true);
                        resp.put("uri", uri);
                        resp.put("folderName", name != null ? name : "Configured Folder");
                    } else {
                        resp.put("status", "success");
                        resp.put("configured", false);
                    }
                    returnToJs(callbackId, resp.toString());
                } catch (Exception e) {
                    sendError(callbackId, e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void getMediaFolder(String callbackId) {
            executorService.execute(() -> {
                try {
                    SharedPreferences prefs = getSharedPreferences("ledgermate_media_prefs", Context.MODE_PRIVATE);
                    String uri = prefs.getString("media_folder_uri", null);
                    String name = prefs.getString("media_folder_name", null);
                    JSONObject resp = new JSONObject();
                    if (uri != null && !uri.isEmpty()) {
                        resp.put("status", "success");
                        resp.put("configured", true);
                        resp.put("uri", uri);
                        resp.put("folderName", name != null ? name : "Configured Media Folder");
                    } else {
                        resp.put("status", "success");
                        resp.put("configured", false);
                    }
                    returnToJs(callbackId, resp.toString());
                } catch (Exception e) {
                    sendError(callbackId, e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void writeBackupFile(String uriStr, String fileName, String jsonContent, String callbackId) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) {
                sendError(callbackId, "Untrusted origin");
                return;
            }
            executorService.execute(() -> {
                try {
                    String targetUriStr = uriStr;
                    if (targetUriStr == null || targetUriStr.isEmpty()) {
                        SharedPreferences prefs = getSharedPreferences("ledgermate_backup_prefs", Context.MODE_PRIVATE);
                        targetUriStr = prefs.getString("backup_folder_uri", null);
                    }
                    if (targetUriStr == null || targetUriStr.isEmpty()) {
                        sendError(callbackId, "No backup folder configured on device.");
                        return;
                    }

                    Uri treeUri = Uri.parse(targetUriStr);
                    DocumentFile dir = DocumentFile.fromTreeUri(MainActivity.this, treeUri);
                    if (dir == null || !dir.exists() || !dir.isDirectory()) {
                        sendError(callbackId, "Backup directory not accessible. Please re-select the folder.");
                        return;
                    }

                    String name = (fileName != null && !fileName.isEmpty()) ? fileName : ("LedgerMate_Backup_" + System.currentTimeMillis() + ".json");
                    if (!name.endsWith(".json")) name += ".json";

                    DocumentFile backupFile = dir.createFile("application/json", name);
                    if (backupFile == null) {
                        sendError(callbackId, "Could not create backup file in selected directory.");
                        return;
                    }

                    try (OutputStream out = getContentResolver().openOutputStream(backupFile.getUri())) {
                        if (out == null) {
                            sendError(callbackId, "Could not open stream to write backup file.");
                            return;
                        }
                        out.write(jsonContent.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                        out.flush();
                    }

                    // Compress and archive older backups into Backups/ without deleting
                    int archived = performBackupArchivingAndCompression(dir);

                    JSONObject resp = new JSONObject();
                    resp.put("status", "success");
                    resp.put("fileName", name);
                    resp.put("fileUri", backupFile.getUri().toString());
                    resp.put("archivedCount", archived);
                    resp.put("prunedCount", 0);
                    resp.put("timestamp", System.currentTimeMillis());
                    returnToJs(callbackId, resp.toString());

                } catch (Exception e) {
                    sendError(callbackId, "Failed to save backup: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
                }
            });
        }

        @JavascriptInterface
        public void writeMediaFile(String uriStr, String fileName, String base64Content, String mimeType, long lastModified, String callbackId) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) {
                sendError(callbackId, "Untrusted origin");
                return;
            }
            executorService.execute(() -> {
                try {
                    String targetUriStr = uriStr;
                    if (targetUriStr == null || targetUriStr.isEmpty()) {
                        SharedPreferences prefs = getSharedPreferences("ledgermate_media_prefs", Context.MODE_PRIVATE);
                        targetUriStr = prefs.getString("media_folder_uri", null);
                    }
                    if (targetUriStr == null || targetUriStr.isEmpty()) {
                        sendError(callbackId, "No destination media folder configured on device. Please select a folder.");
                        return;
                    }

                    Uri treeUri = Uri.parse(targetUriStr);
                    String rawBaseName = (fileName != null && !fileName.isEmpty()) ? new File(fileName).getName() : ("media_" + System.currentTimeMillis());
                    String name = rawBaseName.replaceAll("[^a-zA-Z0-9._-]", "_");
                    if (name.isEmpty() || ".".equals(name) || "..".equals(name)) {
                        name = "media_" + System.currentTimeMillis();
                    }
                    String targetMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "application/octet-stream";
                    byte[] data = android.util.Base64.decode(base64Content, android.util.Base64.DEFAULT);

                    // Method A: Direct Physical File Writing (Ensures Linux Inode mtime is 100% accurately set)
                    File physicalDir = resolvePhysicalDirectory(treeUri);
                    boolean canWriteDirect = physicalDir != null && (
                        physicalDir.canWrite() ||
                        (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && Environment.isExternalStorageManager())
                    );

                    if (physicalDir != null && canWriteDirect) {
                        try {
                            if (!physicalDir.exists()) {
                                physicalDir.mkdirs();
                            }
                            File targetFile = new File(physicalDir, name);
                            if (!targetFile.getCanonicalPath().startsWith(physicalDir.getCanonicalPath() + File.separator)) {
                                sendError(callbackId, "Invalid target filename");
                                return;
                            }
                            if (targetFile.exists()) {
                                try { targetFile.delete(); } catch (Exception ignored) {}
                            }

                            try (FileOutputStream fos = new FileOutputStream(targetFile)) {
                                fos.write(data);
                                fos.flush();
                            }

                            if (lastModified > 0) {
                                targetFile.setLastModified(lastModified);
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                    try {
                                        java.nio.file.Files.setLastModifiedTime(
                                            targetFile.toPath(),
                                            java.nio.file.attribute.FileTime.fromMillis(lastModified)
                                        );
                                    } catch (Throwable ignored) {}
                                }
                            }

                            // Trigger Android MediaStore & Gallery scan with exact timestamp
                            MediaScannerConnection.scanFile(MainActivity.this, new String[]{targetFile.getAbsolutePath()}, new String[]{targetMime}, (path, scannedUri) -> {
                                if (scannedUri != null && lastModified > 0) {
                                    try {
                                        ContentValues mValues = new ContentValues();
                                        mValues.put(MediaStore.MediaColumns.DATE_MODIFIED, lastModified / 1000);
                                        mValues.put("datetaken", lastModified);
                                        getContentResolver().update(scannedUri, mValues, null, null);
                                    } catch (Throwable ignored) {}
                                }
                            });

                            JSONObject resp = new JSONObject();
                            resp.put("status", "success");
                            resp.put("fileName", name);
                            resp.put("fileUri", Uri.fromFile(targetFile).toString());
                            resp.put("timestamp", lastModified > 0 ? lastModified : System.currentTimeMillis());
                            returnToJs(callbackId, resp.toString());
                            return;
                        } catch (Exception directErr) {
                            android.util.Log.w("MainActivity", "Direct physical file write failed, falling back to SAF: " + directErr.getMessage());
                        }
                    }

                    // Method B: SAF DocumentFile Fallback (for restricted sandboxed storage providers)
                    DocumentFile dir = DocumentFile.fromTreeUri(MainActivity.this, treeUri);
                    if (dir == null || !dir.exists() || !dir.isDirectory()) {
                        sendError(callbackId, "Destination directory not accessible. Please re-select the folder.");
                        return;
                    }

                    DocumentFile existing = dir.findFile(name);
                    if (existing != null && existing.exists()) {
                        try { existing.delete(); } catch (Exception ignored) {}
                    }

                    DocumentFile mediaFile = dir.createFile(targetMime, name);
                    if (mediaFile == null) {
                        sendError(callbackId, "Could not create file '" + name + "' in selected directory.");
                        return;
                    }

                    try (OutputStream out = getContentResolver().openOutputStream(mediaFile.getUri())) {
                        if (out == null) {
                            sendError(callbackId, "Could not open stream to write media file.");
                            return;
                        }
                        out.write(data);
                        out.flush();
                    }

                    if (lastModified > 0) {
                        trySetLastModified(mediaFile.getUri(), lastModified);
                    }

                    JSONObject resp = new JSONObject();
                    resp.put("status", "success");
                    resp.put("fileName", name);
                    resp.put("fileUri", mediaFile.getUri().toString());
                    resp.put("timestamp", lastModified > 0 ? lastModified : System.currentTimeMillis());
                    returnToJs(callbackId, resp.toString());

                } catch (Exception e) {
                    sendError(callbackId, "Failed to write media file: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
                }
            });
        }

        @JavascriptInterface
        public void hasManageStoragePermission(String callbackId) {
            try {
                boolean granted = true;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    granted = Environment.isExternalStorageManager();
                }
                JSONObject resp = new JSONObject();
                resp.put("status", "success");
                resp.put("granted", granted);
                returnToJs(callbackId, resp.toString());
            } catch (Exception e) {
                sendError(callbackId, e.getMessage());
            }
        }

        @JavascriptInterface
        public void requestManageStoragePermission(String callbackId) {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        if (!Environment.isExternalStorageManager()) {
                            Intent intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                            intent.setData(Uri.parse("package:" + getPackageName()));
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(intent);
                        }
                    }
                    JSONObject resp = new JSONObject();
                    resp.put("status", "success");
                    returnToJs(callbackId, resp.toString());
                } catch (Exception e) {
                    try {
                        Intent fallbackIntent = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                        fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(fallbackIntent);
                        JSONObject resp = new JSONObject();
                        resp.put("status", "success");
                        returnToJs(callbackId, resp.toString());
                    } catch (Exception ex) {
                        sendError(callbackId, ex.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void pruneBackups(String uriStr, int maxDays, int maxCount, String callbackId) {
            executorService.execute(() -> {
                try {
                    String targetUriStr = uriStr;
                    if (targetUriStr == null || targetUriStr.isEmpty()) {
                        SharedPreferences prefs = getSharedPreferences("ledgermate_backup_prefs", Context.MODE_PRIVATE);
                        targetUriStr = prefs.getString("backup_folder_uri", null);
                    }
                    if (targetUriStr == null || targetUriStr.isEmpty()) {
                        sendError(callbackId, "No backup folder configured.");
                        return;
                    }
                    Uri treeUri = Uri.parse(targetUriStr);
                    DocumentFile dir = DocumentFile.fromTreeUri(MainActivity.this, treeUri);
                    if (dir == null || !dir.exists() || !dir.isDirectory()) {
                        sendError(callbackId, "Backup directory not accessible.");
                        return;
                    }
                    int archived = performBackupArchivingAndCompression(dir);
                    JSONObject resp = new JSONObject();
                    resp.put("status", "success");
                    resp.put("archivedCount", archived);
                    resp.put("prunedCount", 0);
                    returnToJs(callbackId, resp.toString());
                } catch (Exception e) {
                    sendError(callbackId, "Prune failed: " + e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void canAuthenticateBiometrics(String callbackId) {
            try {
                BiometricManager biometricManager = BiometricManager.from(MainActivity.this);
                int authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
                int canAuth = biometricManager.canAuthenticate(authenticators);
                JSONObject resp = new JSONObject();
                if (canAuth == BiometricManager.BIOMETRIC_SUCCESS) {
                    resp.put("status", "success");
                    resp.put("available", true);
                    resp.put("enrolled", true);
                } else if (canAuth == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) {
                    resp.put("status", "success");
                    resp.put("available", true);
                    resp.put("enrolled", false);
                    resp.put("reason", "none_enrolled");
                } else {
                    resp.put("status", "success");
                    resp.put("available", false);
                    resp.put("enrolled", false);
                    resp.put("reason", "unsupported");
                }
                returnToJs(callbackId, resp.toString());
            } catch (Exception e) {
                sendError(callbackId, "Biometric check failed: " + e.getMessage());
            }
        }

        @JavascriptInterface
        public String getNativeCrashLog() {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return "";
            return getSharedPreferences(THEME_PREFS, Context.MODE_PRIVATE).getString(KEY_CRASH_LOG, "");
        }

        @JavascriptInterface
        public void clearNativeCrashLog() {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return;
            getSharedPreferences(THEME_PREFS, Context.MODE_PRIVATE).edit().remove(KEY_CRASH_LOG).apply();
        }

        @JavascriptInterface
        public void authenticateBiometrics(String title, String subtitle, String callbackId) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) {
                sendError(callbackId, "Untrusted origin");
                return;
            }
            runOnUiThread(() -> {
                try {
                    Executor executor = ContextCompat.getMainExecutor(MainActivity.this);
                    final Cipher hwCipher = createBiometricCipher();
                    BiometricPrompt.AuthenticationCallback authCallback = new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationError(int errorCode, CharSequence errString) {
                            super.onAuthenticationError(errorCode, errString);
                            try {
                                JSONObject resp = new JSONObject();
                                resp.put("status", "error");
                                resp.put("errorCode", errorCode);
                                resp.put("message", errString != null ? errString.toString() : "Authentication error");
                                returnToJs(callbackId, resp.toString());
                            } catch (Exception ignored) {}
                        }

                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            super.onAuthenticationSucceeded(result);
                            try {
                                JSONObject resp = new JSONObject();
                                resp.put("status", "success");
                                resp.put("authenticated", true);
                                resp.put("cryptoBacked", result.getCryptoObject() != null);
                                returnToJs(callbackId, resp.toString());
                            } catch (Exception ignored) {}
                        }

                        @Override
                        public void onAuthenticationFailed() {
                            super.onAuthenticationFailed();
                        }
                    };

                    BiometricPrompt biometricPrompt = new BiometricPrompt(MainActivity.this, executor, authCallback);
                    if (hwCipher != null && BiometricManager.from(MainActivity.this).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS) {
                        BiometricPrompt.PromptInfo strongInfo = new BiometricPrompt.PromptInfo.Builder()
                                .setTitle((title != null && !title.isEmpty()) ? title : "LedgerMate Security")
                                .setSubtitle((subtitle != null && !subtitle.isEmpty()) ? subtitle : "Verify biometric key to unlock")
                                .setNegativeButtonText("Use App PIN")
                                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                                .build();
                        biometricPrompt.authenticate(strongInfo, new BiometricPrompt.CryptoObject(hwCipher));
                    } else {
                        BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                                .setTitle((title != null && !title.isEmpty()) ? title : "LedgerMate Security")
                                .setSubtitle((subtitle != null && !subtitle.isEmpty()) ? subtitle : "Verify your identity to unlock")
                                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                                .build();
                        biometricPrompt.authenticate(promptInfo);
                    }
                } catch (Exception e) {
                    sendError(callbackId, "Failed to launch biometrics: " + e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void openPdfUrl(String url, String title) {
            launchPdfViewerIntent(url, title);
        }

        @JavascriptInterface
        public void saveExportFile(String base64Content, String fileName, String mimeType, boolean openShareSheet, String callbackId) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) {
                if (callbackId != null && !callbackId.isEmpty()) sendError(callbackId, "Untrusted origin");
                return;
            }
            executorService.execute(() -> {
                try {
                    if (base64Content == null || base64Content.trim().isEmpty()) {
                        if (callbackId != null && !callbackId.isEmpty()) sendError(callbackId, "Empty file content");
                        return;
                    }
                    String rawName = (fileName != null && !fileName.trim().isEmpty()) ? fileName.trim() : ("LedgerMate_Export_" + System.currentTimeMillis());
                    String safeName = rawName.replaceAll("[^a-zA-Z0-9._-]", "_");
                    String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.split(";")[0].trim() : "application/octet-stream";
                    byte[] bytes = Base64.decode(base64Content, Base64.DEFAULT);

                    // 1. Write to app cache/exports/ so FileProvider can safely share or view it
                    File exportDir = new File(getCacheDir(), "exports");
                    if (!exportDir.exists()) exportDir.mkdirs();
                    File cacheFile = new File(exportDir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(cacheFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }

                    // 2. Also save to user-visible Downloads when downloading (not solely sharing)
                    if (!openShareSheet) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            try {
                                ContentValues cv = new ContentValues();
                                cv.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                                cv.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                                cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/LedgerMate");
                                cv.put(MediaStore.Downloads.IS_PENDING, 1);
                                Uri dlUri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                                if (dlUri != null) {
                                    try (OutputStream out = getContentResolver().openOutputStream(dlUri)) {
                                        if (out != null) {
                                            out.write(bytes);
                                            out.flush();
                                        }
                                    }
                                    cv.clear();
                                    cv.put(MediaStore.Downloads.IS_PENDING, 0);
                                    getContentResolver().update(dlUri, cv, null, null);
                                }
                            } catch (Exception ignored) {}
                        } else {
                            try {
                                File dlDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                                if (dlDir != null && (dlDir.exists() || dlDir.mkdirs()) && dlDir.canWrite()) {
                                    File dlFile = new File(dlDir, safeName);
                                    try (FileOutputStream dfos = new FileOutputStream(dlFile)) {
                                        dfos.write(bytes);
                                        dfos.flush();
                                    }
                                }
                            } catch (Exception ignored) {}
                        }
                    }

                    Uri shareUri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", cacheFile);
                    runOnUiThread(() -> {
                        try {
                            if (openShareSheet) {
                                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                                shareIntent.setType(safeMime);
                                shareIntent.putExtra(Intent.EXTRA_STREAM, shareUri);
                                shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
                                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                                startActivity(Intent.createChooser(shareIntent, "Share " + safeName));
                            } else {
                                Toast.makeText(MainActivity.this, "Saved to Downloads: " + safeName, Toast.LENGTH_LONG).show();
                                if ("application/pdf".equalsIgnoreCase(safeMime)) {
                                    try {
                                        Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                                        viewIntent.setDataAndType(shareUri, "application/pdf");
                                        viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                                        if (viewIntent.resolveActivity(getPackageManager()) != null) {
                                            startActivity(Intent.createChooser(viewIntent, "Open PDF"));
                                        }
                                    } catch (Exception ignored) {}
                                }
                            }
                        } catch (Exception ignored) {}
                    });

                    if (callbackId != null && !callbackId.isEmpty()) {
                        JSONObject resp = new JSONObject();
                        resp.put("status", "success");
                        resp.put("fileName", safeName);
                        returnToJs(callbackId, resp.toString());
                    }
                } catch (Exception e) {
                    if (callbackId != null && !callbackId.isEmpty()) {
                        sendError(callbackId, "Export failed: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
                    }
                }
            });
        }

        @JavascriptInterface
        public void printCurrentPage(String jobTitle) {
            runOnUiThread(() -> {
                try {
                    if (webView == null) return;
                    PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (pm == null) return;
                    String title = (jobTitle != null && !jobTitle.trim().isEmpty()) ? jobTitle.trim() : "LedgerMate Statement";
                    PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(title);
                    pm.print(title, adapter, new PrintAttributes.Builder().build());
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return;
            if (!isSafeExternalLaunchUrl(url)) return;
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void shareText(String title, String text) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return;
            if (text == null || text.trim().isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("text/plain");
                    sendIntent.putExtra(Intent.EXTRA_SUBJECT, (title != null && !title.trim().isEmpty()) ? title : "LedgerMate App");
                    sendIntent.putExtra(Intent.EXTRA_TEXT, text);
                    Intent chooser = Intent.createChooser(sendIntent, (title != null && !title.trim().isEmpty()) ? title : "Share LedgerMate");
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(chooser);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void shortenUrlAsync(String longUrl, String callbackId) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) {
                sendError(callbackId, "Untrusted origin");
                return;
            }
            executorService.execute(() -> {
                if (!isTrustedApkUrl(longUrl)) {
                    sendError(callbackId, "Invalid URL");
                    return;
                }
                String[] shorteners = new String[] { "is.gd", "tinyurl" };
                for (String provider : shorteners) {
                    HttpURLConnection conn = null;
                    try {
                        String encoded = java.net.URLEncoder.encode(longUrl, "UTF-8");
                        String endpoint = "is.gd".equals(provider)
                            ? "https://is.gd/create.php?format=simple&url=" + encoded
                            : "https://tinyurl.com/api-create.php?url=" + encoded;
                        URL url = new URL(endpoint);
                        conn = (HttpURLConnection) url.openConnection();
                        conn.setRequestMethod("GET");
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(4500);
                        conn.setReadTimeout(4500);
                        conn.setRequestProperty("User-Agent", "LedgerMate-Android/" + getInstalledVersionCode());
                        int code = conn.getResponseCode();
                        if (code == 200) {
                            BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                            StringBuilder sb = new StringBuilder();
                            String line;
                            while ((line = reader.readLine()) != null) sb.append(line);
                            reader.close();
                            String result = sb.toString().trim();
                            if (result.startsWith("https://") && result.length() < 120) {
                                JSONObject resp = new JSONObject();
                                resp.put("status", "success");
                                resp.put("shortUrl", result);
                                returnToJs(callbackId, resp.toString());
                                conn.disconnect();
                                return;
                            }
                        }
                    } catch (Exception ignored) {
                    } finally {
                        if (conn != null) conn.disconnect();
                    }
                }
                sendError(callbackId, "Unable to shorten URL");
            });
        }

        @JavascriptInterface
        public boolean isUpiCaptureEnabled() {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return false;
            return UpiNotificationListener.isCaptureEnabled(MainActivity.this);
        }

        @JavascriptInterface
        public void setUpiCaptureEnabled(boolean enabled) {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return;
            UpiNotificationListener.setCaptureEnabled(MainActivity.this, enabled);
        }

        @JavascriptInterface
        public boolean isNotificationListenerGranted() {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return false;
            return UpiNotificationListener.isNotificationAccessGranted(MainActivity.this);
        }

        @JavascriptInterface
        public void openNotificationListenerSettings() {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"));
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public String consumeCapturedUpiDrafts() {
            if (!isTrustedAppOrigin(currentLoadedWebUrl)) return "[]";
            return UpiNotificationListener.consumeCapturedDrafts(MainActivity.this);
        }

        @JavascriptInterface
        public boolean isSpeechRecognitionAvailable() {
            try {
                Intent probe = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                return probe.resolveActivity(getPackageManager()) != null;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void startSpeechRecognition(String langTag, String callbackId) {
            runOnUiThread(() -> {
                try {
                    pendingSpeechCallbackId = callbackId;
                    Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, (langTag != null && !langTag.isEmpty()) ? langTag : "en-IN");
                    intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your mock interview answer...");
                    speechRecognizerLauncher.launch(intent);
                } catch (Exception e) {
                    pendingSpeechCallbackId = null;
                    sendError(callbackId, "Speech recognizer unavailable: " + e.getMessage());
                }
            });
        }
    }

    private int dpToPx(int dp) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, dp, getResources().getDisplayMetrics()
        ));
    }

    private boolean hasMatchingSigningCertificate(PackageInfo archiveInfo) {
        try {
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? PackageManager.GET_SIGNING_CERTIFICATES
                    : PackageManager.GET_SIGNATURES;
            PackageInfo curInfo = getPackageManager().getPackageInfo(getPackageName(), flags);
            Signature[] curSigs = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && curInfo.signingInfo != null)
                    ? curInfo.signingInfo.getApkContentsSigners()
                    : curInfo.signatures;
            Signature[] archSigs = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && archiveInfo.signingInfo != null)
                    ? archiveInfo.signingInfo.getApkContentsSigners()
                    : archiveInfo.signatures;
            if (curSigs == null || archSigs == null || curSigs.length == 0 || archSigs.length == 0) return false;
            byte[] curHash = MessageDigest.getInstance("SHA-256").digest(curSigs[0].toByteArray());
            for (Signature s : archSigs) {
                byte[] h = MessageDigest.getInstance("SHA-256").digest(s.toByteArray());
                if (MessageDigest.isEqual(curHash, h)) return true;
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    private Cipher createBiometricCipher() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return null;
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            if (!ks.containsAlias(KEYSTORE_ALIAS)) {
                KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
                kg.init(new KeyGenParameterSpec.Builder(
                        KEYSTORE_ALIAS,
                        KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
                )
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                        .setUserAuthenticationRequired(true)
                        .build());
                kg.generateKey();
            }
            SecretKey key = (SecretKey) ks.getKey(KEYSTORE_ALIAS, null);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key);
            return cipher;
        } catch (Exception e) {
            return null;
        }
    }

    private FrameLayout buildNativeSplashOverlay() {
        boolean isDark = getSharedPreferences(THEME_PREFS, Context.MODE_PRIVATE).getBoolean(KEY_THEME_IS_DARK, false);
        FrameLayout overlay = new FrameLayout(this);
        GradientDrawable splashGrad = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{
                        Color.parseColor(isDark ? "#07183B" : "#08296B"),
                        Color.parseColor(isDark ? "#0B2966" : "#0F4BB5")
                }
        );
        overlay.setBackground(splashGrad);
        overlay.setClickable(true);
        overlay.setFocusable(true);

        LinearLayout centerBox = new LinearLayout(this);
        centerBox.setOrientation(LinearLayout.VERTICAL);
        centerBox.setGravity(Gravity.CENTER);

        ImageView logoView = new ImageView(this);
        try {
            logoView.setImageResource(R.drawable.ic_ledgermate_splash);
        } catch (Exception ignored) {
            logoView.setImageResource(R.mipmap.ic_launcher);
        }
        int logoSize = dpToPx(84);
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(logoSize, logoSize);
        logoParams.bottomMargin = dpToPx(16);
        centerBox.addView(logoView, logoParams);

        TextView titleView = new TextView(this);
        titleView.setText("LedgerMate");
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setTextColor(Color.WHITE);
        titleView.setGravity(Gravity.CENTER);
        centerBox.addView(titleView);

        TextView tagLine = new TextView(this);
        tagLine.setText("Track · Plan · Grow");
        tagLine.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        tagLine.setTypeface(Typeface.DEFAULT_BOLD);
        tagLine.setTextColor(Color.parseColor("#7DD3FC"));
        tagLine.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams tagParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        tagParams.topMargin = dpToPx(4);
        tagParams.bottomMargin = dpToPx(18);
        centerBox.addView(tagLine, tagParams);

        TextView subPill = new TextView(this);
        subPill.setText("Your Personal Finance Companion");
        subPill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        subPill.setTextColor(Color.parseColor("#E2E8F0"));
        subPill.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams pillParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        pillParams.bottomMargin = dpToPx(24);
        centerBox.addView(subPill, pillParams);

        ProgressBar spinner = new ProgressBar(this, null, android.R.attr.progressBarStyleSmall);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            spinner.setIndeterminateTintList(ColorStateList.valueOf(Color.parseColor("#34D399")));
        }
        int spinSize = dpToPx(28);
        centerBox.addView(spinner, new LinearLayout.LayoutParams(spinSize, spinSize));

        FrameLayout.LayoutParams boxParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
        );
        overlay.addView(centerBox, boxParams);
        return overlay;
    }

    private void dismissNativeSplash() {
        if (splashDismissed || nativeSplashOverlay == null) return;
        splashDismissed = true;
        nativeSplashOverlay.animate()
                .alpha(0f)
                .scaleX(1.03f)
                .scaleY(1.03f)
                .setDuration(240)
                .withEndAction(() -> {
                    if (nativeSplashOverlay != null) {
                        nativeSplashOverlay.setVisibility(View.GONE);
                    }
                })
                .start();
    }

    private void applySystemBarTheme(boolean isDark) {
        try {
            getSharedPreferences(THEME_PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_THEME_IS_DARK, isDark).apply();
            int statusColor = isDark ? Color.parseColor("#091E4A") : Color.parseColor("#0B3B8C");
            int navColor = isDark ? Color.parseColor("#0F172A") : Color.parseColor("#FFFFFF");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                getWindow().setStatusBarColor(statusColor);
                getWindow().setNavigationBarColor(navColor);
            }
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(false); // Always crisp white icons over Royal Navy TopAppBar
                controller.setAppearanceLightNavigationBars(!isDark);
            }
        } catch (Exception ignored) {}
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network nw = cm.getActiveNetwork();
                if (nw == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(nw);
                return caps != null && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                        || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
            } else {
                NetworkInfo info = cm.getActiveNetworkInfo();
                return info != null && info.isConnected();
            }
        } catch (Exception e) {
            return true;
        }
    }

    private boolean hasBundledIndex() {
        if (cachedHasBundledIndex != null) return cachedHasBundledIndex;
        try (InputStream is = getAssets().open("www/index.html")) {
            cachedHasBundledIndex = true;
        } catch (Exception e) {
            cachedHasBundledIndex = false;
        }
        return cachedHasBundledIndex;
    }

    private WebResourceResponse serveBundledAssetIfAvailable(String rawUrl) {
        if (rawUrl == null || !rawUrl.startsWith(APP_URL)) return null;
        try {
            Uri uri = Uri.parse(rawUrl);
            String path = uri.getPath();
            if (path == null) return null;
            String prefix = "/LedgerMate/";
            int idx = path.indexOf(prefix);
            String rel = idx >= 0 ? path.substring(idx + prefix.length()) : "";
            if (rel.isEmpty() || rel.endsWith("/")) rel = rel + "index.html";
            if (rel.contains("..")) return null;

            InputStream is = getAssets().open("www/" + rel);
            String mime = guessAssetMimeType(rel);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, is);
        } catch (Exception e) {
            return null;
        }
    }

    private String guessAssetMimeType(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        return "application/octet-stream";
    }

    private void registerNetworkMonitor() {
        lastKnownNetworkOnline = isNetworkAvailable();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return;
            nativeNetworkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    useBundledOfflineShell = false;
                    if (!lastKnownNetworkOnline) {
                        lastKnownNetworkOnline = true;
                        dispatchNetworkEvent(true);
                    }
                }

                @Override
                public void onLost(Network network) {
                    boolean onlineNow = isNetworkAvailable();
                    if (lastKnownNetworkOnline != onlineNow) {
                        lastKnownNetworkOnline = onlineNow;
                        dispatchNetworkEvent(onlineNow);
                    }
                }
            };
            cm.registerDefaultNetworkCallback(nativeNetworkCallback);
        } catch (Exception ignored) {}
    }

    private void dispatchNetworkEvent(final boolean online) {
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('lm:native:network',{detail:{online:" + online + "}}));",
                        null
                );
            }
        });
    }

    private void dispatchLifecycleEvent(final String stateName) {
        mainHandler.post(() -> {
            if (webView != null && webView.getUrl() != null) {
                webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('lm:native:lifecycle',{detail:{state:" + JSONObject.quote(stateName) + "}}));",
                        null
                );
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        dispatchLifecycleEvent("pause");
        try { CookieManager.getInstance().flush(); } catch (Exception ignored) {}
    }

    @Override
    protected void onStop() {
        super.onStop();
        try { CookieManager.getInstance().flush(); } catch (Exception ignored) {}
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        try {
            if (nativeNetworkCallback != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) cm.unregisterNetworkCallback(nativeNetworkCallback);
                nativeNetworkCallback = null;
            }
        } catch (Exception ignored) {}
        try {
            if (webView != null) {
                ViewGroup parent = (ViewGroup) webView.getParent();
                if (parent != null) parent.removeView(webView);
                webView.stopLoading();
                webView.setWebChromeClient(null);
                webView.removeAllViews();
                webView.destroy();
                webView = null;
            }
        } catch (Exception ignored) {}
        try {
            mainHandler.removeCallbacksAndMessages(null);
            executorService.shutdownNow();
        } catch (Exception ignored) {}
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    protected void onRestoreInstanceState(Bundle savedInstanceState) {
        super.onRestoreInstanceState(savedInstanceState);
        webView.restoreState(savedInstanceState);
    }
}
