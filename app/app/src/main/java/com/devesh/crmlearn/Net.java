package com.devesh.crmlearn;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

final class Net {
    static final class Result { int code; String body; }

    static Result get(String url) throws Exception {
        if (!url.startsWith("https://")) throw new IllegalArgumentException("https only");
        String current = url;
        for (int hop = 0; hop < 5; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(current).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(20000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) CRMLearn/1.0");
            c.setRequestProperty("Cache-Control", "no-cache");
            int code = c.getResponseCode();
            if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                current = new URL(new URL(current), c.getHeaderField("Location")).toString();
                if (!current.startsWith("https://")) throw new IllegalArgumentException("https only");
                c.disconnect();
                continue;
            }
            Result r = new Result();
            r.code = code;
            InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
            r.body = in == null ? "" : MainActivity.readStream(in);
            c.disconnect();
            return r;
        }
        throw new Exception("too many redirects");
    }
}
