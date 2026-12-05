package com.devesh.crmlearn;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/** Daily check: new regulatory updates in the repo, and quizzes due. Posts one notification. */
public class DailyJob extends JobService {
    @Override
    public boolean onStartJob(JobParameters p) {
        new Thread(() -> { run(this, false); jobFinished(p, false); }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) { return true; }

    static void run(Context ctx, boolean force) {
        SharedPreferences prefs = ctx.getSharedPreferences("daily", Context.MODE_PRIVATE);
        int newNews = 0, due = 0;
        try {
            JSONObject st = new JSONObject(prefs.getString("state", "{}"));
            String base = st.optString("base", "https://raw.githubusercontent.com/deveshusg/crm-learning-app/main/content/");
            JSONArray dueAt = st.optJSONArray("dueAt");
            long now = System.currentTimeMillis();
            if (dueAt != null) for (int i = 0; i < dueAt.length(); i++) if (dueAt.optLong(i) <= now) due++;
            Set<String> seen = new HashSet<>();
            JSONArray seenArr = st.optJSONArray("seenNews");
            if (seenArr != null) for (int i = 0; i < seenArr.length(); i++) seen.add(seenArr.optString(i));
            Net.Result r = Net.get(base + "news.json");
            if (r.code == 200) {
                JSONArray news = new JSONArray(r.body);
                for (int i = 0; i < news.length(); i++) if (!seen.contains(news.getJSONObject(i).optString("id"))) newNews++;
            }
        } catch (Exception ignored) {}
        if (newNews == 0 && due == 0 && !force) return;
        StringBuilder msg = new StringBuilder();
        if (newNews > 0) msg.append(newNews).append(newNews == 1 ? " new regulatory update" : " new regulatory updates");
        if (due > 0) { if (msg.length() > 0) msg.append(" · "); msg.append(due).append(due == 1 ? " card to review" : " cards to review"); }
        if (msg.length() == 0) msg.append("All caught up. Nothing due today.");
        notify(ctx, msg.toString());
    }

    static void notify(Context ctx, String text) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel("daily", "Daily updates", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(ctx, "daily")
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("CRM Learn")
                .setContentText(text)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        try { nm.notify(7, n); } catch (SecurityException ignored) {}
    }
}
