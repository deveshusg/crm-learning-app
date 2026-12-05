package com.devesh.crmlearn;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    static final int REQ_EXPORT = 11, REQ_IMPORT = 12, REQ_TREE = 13;
    static final long MAX_READ = 12L * 1024 * 1024;
    WebView web;
    String pendingExport;
    boolean pageReady = false;
    final List<String> pendingJs = new ArrayList<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#141414"));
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
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#121212"));
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            Insets b = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsets.Type.ime());
            v.setPadding(b.left, b.top, b.right, Math.max(b.bottom, ime.bottom));
            return WindowInsets.CONSUMED;
        });
        setContentView(root);
        web.loadUrl("file:///android_asset/www/index.html");
        DailyReceiver.schedule(this);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
        handleShare(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleShare(intent);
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

    void js(String code) {
        runOnUiThread(() -> {
            if (pageReady) web.evaluateJavascript(code, null);
            else pendingJs.add(code);
        });
    }

    static String readStream(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n; long total = 0;
        while ((n = in.read(buf)) > 0) {
            out.write(buf, 0, n);
            total += n;
            if (total > MAX_READ) { in.close(); throw new Exception("file larger than 12 MB"); }
        }
        in.close();
        return out.toString("UTF-8");
    }

    File cacheFile(String name) {
        File f = new File(new File(getFilesDir(), "content"), name.replace("..", ""));
        f.getParentFile().mkdirs();
        return f;
    }

    File phoneLibrary() {
        File d = new File(getFilesDir(), "library");
        d.mkdirs();
        return d;
    }

    Uri libraryTree() {
        String t = getSharedPreferences("lib", MODE_PRIVATE).getString("tree", null);
        return t == null ? null : Uri.parse(t);
    }

    String displayName(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {}
        String p = uri.getLastPathSegment();
        return p == null ? "shared-file" : p.replaceAll(".*/", "");
    }

    static String safeName(String n) {
        String s = n.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        return s.isEmpty() ? "file" : s;
    }

    /** Save shared bytes into the chosen library folder, or into the app's own library if none is chosen. */
    String saveToLibrary(String name, byte[] data, String mime) throws Exception {
        name = safeName(name);
        Uri tree = libraryTree();
        if (tree != null) {
            try {
                Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                Uri doc = DocumentsContract.createDocument(getContentResolver(), parent, mime == null ? "application/octet-stream" : mime, name);
                if (doc != null) {
                    try (OutputStream os = getContentResolver().openOutputStream(doc)) { os.write(data); }
                    return name;
                }
            } catch (Exception ignored) { /* fall back to the app's own library */ }
        }
        File f = new File(phoneLibrary(), name);
        int i = 1;
        while (f.exists()) {
            int dot = name.lastIndexOf('.');
            String alt = dot > 0 ? name.substring(0, dot) + " (" + i + ")" + name.substring(dot) : name + " (" + i + ")";
            f = new File(phoneLibrary(), alt);
            i++;
        }
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
        return f.getName();
    }

    void handleShare(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        new Thread(() -> {
            List<String> saved = new ArrayList<>();
            try {
                List<Uri> uris = new ArrayList<>();
                if (Intent.ACTION_SEND.equals(action)) {
                    Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                    if (u != null) uris.add(u);
                } else {
                    ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                    if (list != null) uris.addAll(list);
                }
                for (Uri u : uris) {
                    InputStream in = getContentResolver().openInputStream(u);
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[16384]; int n; long total = 0;
                    while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); total += n; if (total > MAX_READ) break; }
                    in.close();
                    if (total > MAX_READ) continue;
                    saved.add(saveToLibrary(displayName(u), out.toByteArray(), getContentResolver().getType(u)));
                }
                if (uris.isEmpty()) {
                    CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                    if (text != null && text.length() > 0) {
                        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
                        String base = subject != null && !subject.trim().isEmpty() ? subject.trim() : "Note " + new java.text.SimpleDateFormat("yyyy-MM-dd HHmm", java.util.Locale.US).format(new java.util.Date());
                        if (base.length() > 60) base = base.substring(0, 60);
                        saved.add(saveToLibrary(base + ".md", text.toString().getBytes(StandardCharsets.UTF_8), "text/markdown"));
                    }
                }
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(this, "Could not save the shared file: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
            if (!saved.isEmpty()) js("window.onLibraryAdded && onLibraryAdded(" + JSONObject.quote(new JSONArray(saved).toString()) + ")");
        }).start();
        intent.setAction(null);
    }

    void walkTree(Uri tree, String docId, String path, JSONArray out, int depth) throws Exception {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        try (Cursor c = getContentResolver().query(children, new String[]{Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME,
                Document.COLUMN_MIME_TYPE, Document.COLUMN_LAST_MODIFIED, Document.COLUMN_SIZE}, null, null, null)) {
            if (c == null) return;
            while (c.moveToNext()) {
                String id = c.getString(0), name = c.getString(1), mime = c.getString(2);
                if (name == null || name.startsWith(".")) continue;
                if (Document.MIME_TYPE_DIR.equals(mime)) {
                    if (depth < 5) walkTree(tree, id, path + name + "/", out, depth + 1);
                } else {
                    JSONObject o = new JSONObject();
                    o.put("u", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString());
                    o.put("n", name); o.put("p", path); o.put("m", c.getLong(3)); o.put("s", c.getLong(4)); o.put("src", "folder");
                    out.put(o);
                }
            }
        }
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
            } else if (req == REQ_TREE) {
                getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                getSharedPreferences("lib", MODE_PRIVATE).edit().putString("tree", uri.toString()).apply();
                js("window.onLibraryPicked && onLibraryPicked()");
            }
        } catch (Exception e) {
            Toast.makeText(this, "Could not use that file or folder: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    class Bridge {
        @JavascriptInterface
        public void ready() {
            runOnUiThread(() -> {
                pageReady = true;
                for (String c : pendingJs) web.evaluateJavascript(c, null);
                pendingJs.clear();
            });
        }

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
                startActivity(Intent.createChooser(i, "Send to…"));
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
        public void pickLibrary() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                i.addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                startActivityForResult(i, REQ_TREE);
            });
        }

        @JavascriptInterface
        public String libraryFolderName() {
            Uri t = libraryTree();
            if (t == null) return "";
            String id = DocumentsContract.getTreeDocumentId(t);
            return id.contains(":") ? id.substring(id.indexOf(':') + 1) : id;
        }

        @JavascriptInterface
        public void listLibraryAsync(String id) {
            new Thread(() -> {
                JSONArray out = new JSONArray();
                String err = "";
                Uri tree = libraryTree();
                if (tree != null) {
                    try { walkTree(tree, DocumentsContract.getTreeDocumentId(tree), "", out, 0); }
                    catch (Exception e) { err = "Lost access to the folder. Choose it again in Library."; }
                }
                File[] own = phoneLibrary().listFiles();
                if (own != null) for (File f : own) {
                    if (!f.isFile()) continue;
                    try {
                        JSONObject o = new JSONObject();
                        o.put("u", "app:" + f.getName()); o.put("n", f.getName()); o.put("p", "");
                        o.put("m", f.lastModified()); o.put("s", f.length()); o.put("src", "app");
                        out.put(o);
                    } catch (Exception ignored) {}
                }
                String payload;
                try { payload = new JSONObject().put("files", out).put("error", err).toString(); } catch (Exception e) { payload = "{\"files\":[]}"; }
                js("window.onFetch(" + JSONObject.quote(id) + ",200," + JSONObject.quote(payload) + ")");
            }).start();
        }

        @JavascriptInterface
        public void readLibraryAsync(String u, String id) {
            new Thread(() -> {
                String body = null; int code = 200;
                try {
                    if (u.startsWith("app:")) body = readStream(new FileInputStream(new File(phoneLibrary(), safeName(u.substring(4)))));
                    else body = readStream(getContentResolver().openInputStream(Uri.parse(u)));
                } catch (Exception e) { code = 0; body = e.getMessage(); }
                js("window.onFetch(" + JSONObject.quote(id) + "," + code + "," + (body == null ? "null" : JSONObject.quote(body)) + ")");
            }).start();
        }

        @JavascriptInterface
        public void openLibraryFile(String u) {
            runOnUiThread(() -> {
                try {
                    if (u.startsWith("app:")) { Toast.makeText(MainActivity.this, "This file is stored inside the app", Toast.LENGTH_SHORT).show(); return; }
                    Intent i = new Intent(Intent.ACTION_VIEW);
                    i.setDataAndType(Uri.parse(u), getContentResolver().getType(Uri.parse(u)));
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(i, "Open with…"));
                } catch (Exception e) { Toast.makeText(MainActivity.this, "No app can open this file", Toast.LENGTH_SHORT).show(); }
            });
        }

        @JavascriptInterface
        public boolean deleteLibraryFile(String u) {
            try {
                if (u.startsWith("app:")) return new File(phoneLibrary(), safeName(u.substring(4))).delete();
                return DocumentsContract.deleteDocument(getContentResolver(), Uri.parse(u));
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public String version() { return BuildConfigShim.VERSION; }

        @JavascriptInterface
        public int versionCode() { return BuildConfigShim.CODE; }

        @JavascriptInterface
        public void testNotification() { new Thread(() -> DailyJob.run(MainActivity.this, true)).start(); }
    }
}
