package io.github.gregorygittools.atlas;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;

// распознавание речи для сайта (ROADMAP «Разговор вживую»): в окне приложения (WebView) нет Web Speech API.
// Сайт (core/listen.js) зовёт AtlasListen.start(номер, язык) — слушает распознавание телефона (Google, Samsung;
// без сети — если язык скачан в телефоне); по ходу и в конце — window.atlasListen(номер, "part" | "done" | "error", текст).
// Микрофона не дали — сперва вопрос Android, после «Разрешить» слушание начинается само
class Listen {
    static final int ASK = 10;

    private final MainActivity act;
    private SpeechRecognizer rec;
    private String id = null;
    private String[] pending = null; // фраза, ждущая разрешения на микрофон

    Listen(MainActivity act) { this.act = act; }

    private void send(String id, String kind, String text) {
        act.runOnUiThread(() -> {
            WebView w = act.getBridge().getWebView();
            if (w != null) w.evaluateJavascript("window.atlasListen&&atlasListen(" + org.json.JSONObject.quote(id) + ",\"" + kind + "\"," + org.json.JSONObject.quote(text) + ")", null);
        });
    }

    private void finish(String kind, String text) {
        if (id == null) return;
        String was = id;
        id = null;
        send(was, kind, text);
    }

    private static String first(Bundle b) {
        ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return r == null || r.isEmpty() ? "" : r.get(0);
    }

    @JavascriptInterface public void start(String id, String lang) {
        act.runOnUiThread(() -> begin(id, lang));
    }

    private void begin(String newId, String lang) {
        if (id != null) { if (rec != null) rec.cancel(); finish("done", ""); }
        if (ContextCompat.checkSelfPermission(act, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pending = new String[] { newId, lang };
            ActivityCompat.requestPermissions(act, new String[] { Manifest.permission.RECORD_AUDIO }, ASK);
            return;
        }
        id = newId;
        if (!SpeechRecognizer.isRecognitionAvailable(act)) { finish("error", "в телефоне нет распознавания речи"); return; }
        if (rec == null) {
            rec = SpeechRecognizer.createSpeechRecognizer(act);
            rec.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle p) { }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float db) { }
                @Override public void onBufferReceived(byte[] b) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onEvent(int type, Bundle p) { }
                @Override public void onPartialResults(Bundle b) { String t = first(b); if (id != null && !t.isEmpty()) send(id, "part", t); }
                @Override public void onResults(Bundle b) { finish("done", first(b)); }
                @Override public void onError(int e) {
                    // не расслышал — просто пусто, как в браузере
                    if (e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) finish("done", "");
                    else finish("error", why(e));
                }
            });
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        rec.startListening(i);
    }

    private static String why(int e) {
        switch (e) {
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER: return "нужен интернет или скачанный в телефоне язык";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "нет доступа к микрофону";
            case SpeechRecognizer.ERROR_AUDIO: return "микрофон не отвечает";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "распознавание занято — попробуйте ещё раз";
            case 12: case 13: return "этот язык телефон не распознаёт"; // ERROR_LANGUAGE_NOT_SUPPORTED / _UNAVAILABLE (Android 12+)
            default: return "не распозналось (" + e + ")";
        }
    }

    @JavascriptInterface public void stop() { act.runOnUiThread(() -> { if (rec != null && id != null) rec.stopListening(); }); }

    @JavascriptInterface public void cancel() {
        act.runOnUiThread(() -> {
            pending = null;
            if (rec != null) rec.cancel();
            id = null;
        });
    }

    // ответ на вопрос о микрофоне (MainActivity.onRequestPermissionsResult)
    void permission(boolean granted) {
        String[] p = pending;
        pending = null;
        if (p == null) return;
        if (granted) begin(p[0], p[1]);
        else send(p[0], "error", "нет доступа к микрофону");
    }

    void shutdown() {
        if (rec != null) rec.destroy();
        rec = null;
    }
}
