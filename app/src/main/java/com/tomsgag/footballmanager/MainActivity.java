package com.tomsgag.footballmanager;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import androidx.webkit.WebViewAssetLoader;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * The game runs as a touch-friendly web page inside the app (assets/index.html),
 * the same approach as Free TV. The page works in portrait and landscape and
 * saves the game on the phone itself.
 */
public class MainActivity extends Activity {

    private static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private WebView web;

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
                startActivity(new Intent(Intent.ACTION_VIEW, u));   // links (e.g. the update download) open in the browser
                return true;
            }
        });
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl("https://" + HOST + "/assets/index.html");
        setContentView(web);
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

    class Bridge {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public int build() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public String updateUrl() { return BuildConfig.UPDATE_URL; }
    }
}
