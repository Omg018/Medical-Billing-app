package com.medcare.billing;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

public class DailyReminderReceiver extends BroadcastReceiver {

    public static final String PREFS_NAME = "medcare_notif_prefs";
    public static final String CHANNEL_ALERTS = "medcare_alerts";
    public static final String CHANNEL_BACKUP = "medcare_backup";
    public static final String ACTION_DAILY_REMINDER = "com.medcare.billing.ACTION_DAILY_REMINDER";
    private static final int DAILY_ALARM_REQUEST = 4301;
    private static final int DAILY_NOTIF_ID = 7102;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean("dailyReminderEnabled", true);

        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            if (enabled) {
                scheduleDailyEveningReminder(context);
            }
            return;
        }

        if (!enabled) return;
        if (!hasNotificationPermission(context)) return;

        ensureChannels(context);
        String todayIso = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        String lastBackupDate = prefs.getString("lastBackupDate", "");
        String summaryBody = prefs.getString("lastSummaryBody", "");
        boolean backupMissingToday = !todayIso.equals(lastBackupDate);

        if (!backupMissingToday && (summaryBody == null || summaryBody.isEmpty() || summaryBody.contains("No urgent alerts"))) {
            return;
        }

        String title = backupMissingToday ? "MedCare Daily Backup Reminder" : "MedCare Shop Alerts";
        String body = backupMissingToday
                ? "Today's billing backup is not saved yet. Open MedCare to export .JSON or save to Google Drive."
                : summaryBody;

        postSystemNotification(context, CHANNEL_BACKUP, DAILY_NOTIF_ID, title, body);
    }

    public static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true;
        }
        return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel alertsChannel = new NotificationChannel(
                CHANNEL_ALERTS,
                "Important Stock, Expiry & License Alerts",
                NotificationManager.IMPORTANCE_HIGH
        );
        alertsChannel.setDescription("Urgent alerts for expired stock, low inventory, dues, and license renewal.");
        nm.createNotificationChannel(alertsChannel);

        NotificationChannel backupChannel = new NotificationChannel(
                CHANNEL_BACKUP,
                "Daily Backup Reminders",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        backupChannel.setDescription("Daily evening reminder to back up bills, stock & Khata.");
        nm.createNotificationChannel(backupChannel);
    }

    public static void postSystemNotification(Context context, String channelId, int notifId, String title, String body) {
        try {
            if (!hasNotificationPermission(context)) return;
            ensureChannels(context);

            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                piFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent contentIntent = PendingIntent.getActivity(context, notifId, openIntent, piFlags);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(CHANNEL_ALERTS.equals(channelId) ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT)
                    .setAutoCancel(true)
                    .setContentIntent(contentIntent);

            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(notifId, builder.build());
            }
        } catch (Exception ignored) {
        }
    }

    public static void scheduleDailyEveningReminder(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, DailyReminderReceiver.class);
        intent.setAction(ACTION_DAILY_REMINDER);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(context, DAILY_ALARM_REQUEST, intent, flags);

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 20); // 8:30 PM shop closing backup reminder
        cal.set(Calendar.MINUTE, 30);
        cal.set(Calendar.SECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis()) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }
        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), AlarmManager.INTERVAL_DAY, pi);
    }

    public static void cancelDailyEveningReminder(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, DailyReminderReceiver.class);
        intent.setAction(ACTION_DAILY_REMINDER);
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(context, DAILY_ALARM_REQUEST, intent, flags);
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }
}

