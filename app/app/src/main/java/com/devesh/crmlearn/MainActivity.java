package com.devesh.crmlearn;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    static final int REQ_EXPORT = 11, REQ_IMPORT = 12;
    WebView web;
    String pendingExport;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.WHITE);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                if (u.startsWith("file:///android_asset/")) return false;
                openExternal(u);
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("file:///android_asset/www/index.html");
        DailyReceiver.schedule(this);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack ? appBack() : false", v -> {
            if (!"true".equals(v)) MainActivity.super.onBackPressed();
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.evaluateJavascript("window.appResume && appResume()", null);
    }

    void openExternal(String u) {
        if (!(u.startsWith("https://") || u.startsWith("http://"))) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (Exception ignored) {}
    }

    void js(String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }

    static String readStream(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toString("UTF-8");
    }

    File cacheFile(String name) {
        File f = new File(new File(getFilesDir(), "content"), name.replace("..", ""));
        f.getParentFile().mkdirs();
        return f;
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (res != RESULT_OK || data == null || data.getData() == null) return;
        Uri uri = data.getData();
        try {
            if (req == REQ_EXPORT && pendingExport != null) {
                OutputStream os = getContentResolver().openOutputStream(uri, "wt");
                os.write(pendingExport.getBytes(StandardCharsets.UTF_8));
                os.close();
                pendingExport = null;
                Toast.makeText(this, "Backup saved", Toast.LENGTH_SHORT).show();
            } else if (req == REQ_IMPORT) {
                String text = readStream(getContentResolver().openInputStream(uri));
                js("window.onRestore(" + JSONObject.quote(text) + ")");
            }
        } catch (Exception e) {
            Toast.makeText(this, "Could not read or write the file: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    class Bridge {
        @JavascriptInterface
        public String readAsset(String path) {
            try { return readStream(getAssets().open("www/" + path)); } catch (Exception e) { return null; }
        }

        @JavascriptInterface
        public String readCache(String name) {
            try {
                File f = cacheFile(name);
                return f.exists() ? readStream(new FileInputStream(f)) : null;
            } catch (Exception e) { return null; }
        }

        @JavascriptInterface
        public boolean writeCache(String name, String text) {
            try (FileOutputStream o = new FileOutputStream(cacheFile(name))) {
                o.write(text.getBytes(StandardCharsets.UTF_8));
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public void fetchAsync(String url, String id) {
            new Thread(() -> {
                String body = null; int code = 0;
                try {
                    Net.Result r = Net.get(url);
                    code = r.code; body = r.body;
                } catch (Exception e) { body = null; }
                js("window.onFetch(" + JSONObject.quote(id) + "," + code + "," + (body == null ? "null" : JSONObject.quote(body)) + ")");
            }).start();
        }

        @JavascriptInterface
        public void share(String subject, String text) {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/plain");
                i.putExtra(Intent.EXTRA_SUBJECT, subject);
                i.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(i, "Go deeper with…"));
            });
        }

        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("CRM Learn", text));
                Toast.makeText(MainActivity.this, "Copied", Toast.LENGTH_SHORT).show();
            });
        }

        @JavascriptInterface
        public void open(String url) { runOnUiThread(() -> openExternal(url)); }

        @JavascriptInterface
        public void toast(String msg) { runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show()); }

        @JavascriptInterface
        public void setDaily(String json) {
            getSharedPreferences("daily", MODE_PRIVATE).edit().putString("state", json).apply();
        }

        @JavascriptInterface
        public void exportBackup(String json, String fileName) {
            pendingExport = json;
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, fileName);
                startActivityForResult(i, REQ_EXPORT);
            });
        }

        @JavascriptInterface
        public void importBackup() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                startActivityForResult(i, REQ_IMPORT);
            });
        }

        @JavascriptInterface
        public String version() { return BuildConfigShim.VERSION; }

        @JavascriptInterface
        public void testNotification() { new Thread(() -> DailyJob.run(MainActivity.this, true)).start(); }
    }
}
