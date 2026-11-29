package io.github.gregorygittools.atlas;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

// звук сайта в фоне (Грегори 2026-11-29: «APlayer фоном не играет»): пока на сайте что-то играет (музыка, свой
// голос, аудиогид) — служба переднего плана со строкой в шторке. Без неё Samsung усыпляет свёрнутое приложение,
// и WebView замолкает. Строка: что играет, «Пауза» (сайт ставит на паузу всё своё) и щелчок — открыть Atlas.
// Сайт сообщает сам (AtlasMedia.state в MainActivity, core/app-media.js); замолчал — служба уходит через 3 с,
// чтобы смена песни не мигала строкой. Из свёрнутого приложения Android новую службу не пускает — поэтому уже
// запущенная только меняет строку, а не перезапускается, и в свёрнутом приложении не уходит сразу (MainActivity)
public class MediaService extends Service {
    static final String PLAY = "play", STOP = "stop", PAUSE = "pause";
    private static final String CHANNEL = "media";
    private static final int ID = 21;
    private static MediaService running;
    private PowerManager.WakeLock wake;

    static void send(Context c, String action, String title) {
        MediaService s = running;
        if (PLAY.equals(action) && s != null) { s.show(title); return; }
        if (!PLAY.equals(action) && s == null) return;
        Intent i = new Intent(c, MediaService.class).setAction(action).putExtra("title", title);
        try {
            if (PLAY.equals(action)) ContextCompat.startForegroundService(c, i);
            else c.startService(i);
        } catch (RuntimeException e) { /* свёрнуто — Android не пустил: звук идёт, пока не уснёт */ }
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int startId) {
        String a = i != null ? i.getAction() : null;
        if (PLAY.equals(a)) {
            show(i.getStringExtra("title"));
            running = this;
            if (wake == null) {
                wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "atlas:media");
                wake.setReferenceCounted(false);
            }
            wake.acquire(6 * 60 * 60 * 1000L); // на всякий случай не дольше 6 ч
            return START_NOT_STICKY;
        }
        if (PAUSE.equals(a)) MainActivity.pauseSite();
        stopSelf();
        return START_NOT_STICKY;
    }

    private void show(String title) {
        ServiceCompat.startForeground(this, ID, note(title == null || title.isEmpty() ? "Звук Atlas" : title),
            Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0);
    }

    @Override
    public void onDestroy() {
        if (running == this) running = null;
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }

    private Notification note(String title) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Музыка и голос", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent open = PendingIntent.getActivity(this, 20, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), flags);
        PendingIntent pause = PendingIntent.getService(this, 21, new Intent(this, MediaService.class).setAction(PAUSE), flags);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_music)
            .setContentTitle(title)
            .setContentText("Atlas")
            .setContentIntent(open)
            .addAction(R.drawable.ic_note_pause, "Пауза", pause)
            .setOngoing(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build();
    }
}
