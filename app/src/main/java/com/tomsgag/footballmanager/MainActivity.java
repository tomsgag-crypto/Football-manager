package com.tomsgag.footballmanager;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * The game runs as a touch-friendly web page inside the app (assets/index.html).
 * Native extras: the UPDATE button (downloads the newest APK from the fixed GitHub
 * link and opens the installer), sharing a save file, and picking a save file to import.
 */
public class MainActivity extends Activity {

    private static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final int PICK_FILE = 41;
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor("#0b1f14"));
        w.setNavigationBarColor(Color.parseColor("#0b1f14"));

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0b1f14"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);      // saved games
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);                // layout stays the same whatever the phone's font size
        web.addJavascriptInterface(new Bridge(), "Android");
        // Serve the game from a proper https address inside the app, so saved games are stored reliably
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return loader.shouldInterceptRequest(r.getUrl());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost())) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, u));
                return true;
            }
        });
        // "Choose file" for importing a save
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try { startActivityForResult(Intent.createChooser(i, "Choose your save file"), PICK_FILE); }
                catch (Exception e) { fileCallback = null; return false; }
                return true;
            }
        });
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl("https://" + HOST + "/assets/index.html");
        setContentView(web);
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == PICK_FILE && fileCallback != null) {
            Uri[] out = null;
            if (res == RESULT_OK && data != null && data.getData() != null) out = new Uri[]{data.getData()};
            fileCallback.onReceiveValue(out);
            fileCallback = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        // Let the game handle Back first (close a screen); leave the app only from the home screen
        web.evaluateJavascript("window.handleBack ? window.handleBack() : false", r -> {
            if (!"true".equals(r)) MainActivity.super.onBackPressed();
        });
    }

    @Override protected void onPause() { super.onPause(); web.evaluateJavascript("window.onAppPause && onAppPause()", null); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }

    private void js(final String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }
    private static String q(String s) { return JSONObject.quote(s == null ? "" : s); }

    private static byte[] fetch(String url, ProgressFn fn) throws Exception {
        String u = url;
        for (int hop = 0; hop < 6; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000); c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "FootballManager-Android");
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) { u = new URL(new URL(u), c.getHeaderField("Location")).toString(); c.disconnect(); continue; }
            if (code != 200) throw new Exception("HTTP " + code);
            long total = c.getContentLengthLong();
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream bo = new ByteArrayOutputStream()) {
                byte[] buf = new byte[65536]; int n; long got = 0, lastPct = -1;
                while ((n = in.read(buf)) > 0) {
                    bo.write(buf, 0, n); got += n;
                    if (fn != null && total > 0) { long pct = got * 100 / total; if (pct != lastPct) { lastPct = pct; fn.on((int) pct); } }
                }
                return bo.toByteArray();
            }
        }
        throw new Exception("Too many redirects");
    }
    interface ProgressFn { void on(int pct); }

    class Bridge {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public int build() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public String updateUrl() { return BuildConfig.UPDATE_URL; }

        // Matches are shown sideways; other screens follow how the phone is held
        @JavascriptInterface public void landscape(final boolean on) {
            runOnUiThread(() -> setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED));
        }

        // Is there a newer version? Answers through window.onUpdateInfo(newestBuild, newestVersion, error)
        @JavascriptInterface public void checkUpdate() {
            new Thread(() -> {
                try {
                    JSONObject o = new JSONObject(new String(fetch(BuildConfig.VERSION_URL + "?t=" + System.currentTimeMillis(), null), StandardCharsets.UTF_8));
                    js("window.onUpdateInfo && onUpdateInfo(" + o.optInt("build") + "," + q(o.optString("version")) + ",'')");
                } catch (Exception e) {
                    js("window.onUpdateInfo && onUpdateInfo(0,''," + q(e.getMessage()) + ")");
                }
            }).start();
        }

        // Download the newest APK and open the installer (progress through window.onUpdateProgress(pct, error))
        @JavascriptInterface public void installUpdate() {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))));
                js("window.onUpdateProgress && onUpdateProgress(-1,'ALLOW THIS APP TO INSTALL UPDATES, THEN TAP UPDATE AGAIN.')");
                return;
            }
            new Thread(() -> {
                try {
                    byte[] apk = fetch(BuildConfig.UPDATE_URL + "?t=" + System.currentTimeMillis(), pct -> js("window.onUpdateProgress && onUpdateProgress(" + pct + ",'')"));
                    File f = new File(getCacheDir(), "FootballManager-update.apk");
                    try (OutputStream o = new FileOutputStream(f)) { o.write(apk); }
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                    Intent i = new Intent(Intent.ACTION_VIEW);
                    i.setDataAndType(uri, "application/vnd.android.package-archive");
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    runOnUiThread(() -> startActivity(i));
                    js("window.onUpdateProgress && onUpdateProgress(100,'')");
                } catch (Exception e) {
                    js("window.onUpdateProgress && onUpdateProgress(-1," + q("DOWNLOAD FAILED: " + e.getMessage()) + ")");
                }
            }).start();
        }

        // Share a save file (to Drive, Files, email...)
        @JavascriptInterface public void shareFile(String name, String text) {
            try {
                File f = new File(getCacheDir(), name);
                try (OutputStream o = new FileOutputStream(f)) { o.write(text.getBytes(StandardCharsets.UTF_8)); }
                Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/plain");
                i.putExtra(Intent.EXTRA_STREAM, uri);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(Intent.createChooser(i, "Save your game file")));
            } catch (Exception e) {
                js("window.onShareError && onShareError(" + q(e.getMessage()) + ")");
            }
        }
    }
}
