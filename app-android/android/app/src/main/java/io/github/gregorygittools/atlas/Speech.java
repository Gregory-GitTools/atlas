package io.github.gregorygittools.atlas;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.util.Locale;

// голос телефона для сайта (Грегори 2026-11-29: «на Samsung перестал слышать озвучку»): в окне приложения
// (WebView) нет speechSynthesis — экскурсии и разговорники молчали. Сайт (core/speech.js) зовёт
// AtlasSpeech.speak(номер, текст, язык) — читает голос, выбранный в настройках телефона (Samsung, Google);
// дочитал или сбился — window.atlasSpeechDone(номер, ок). has(язык): "yes" — голос этого языка есть,
// "no" — нет, "wait" — синтезатор ещё не готов
class Speech {
    interface Playing { void set(boolean on); }

    private final MainActivity act;
    private final Playing playing;
    private TextToSpeech tts;
    private boolean ready = false;
    private String[] waiting = null; // фраза, пришедшая до готовности
    private volatile String current = null; // что читается сейчас: прерванная прежняя фраза строку в шторке не гасит

    Speech(MainActivity act, Playing playing) {
        this.act = act;
        this.playing = playing;
    }

    private void init() {
        if (tts != null) return;
        tts = new TextToSpeech(act, (status) -> {
            ready = status == TextToSpeech.SUCCESS;
            String[] w = waiting;
            waiting = null;
            if (w != null) {
                if (ready) speak(w[0], w[1], w[2]);
                else done(w[0], false);
            }
        });
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { if (id.endsWith("#last")) done(base(id), true); }
            @Override public void onError(String id) { done(base(id), false); }
            @Override public void onStop(String id, boolean interrupted) { done(base(id), false); }
        });
    }

    private static String base(String id) { return id.replaceFirst("#[^#]*$", ""); } // номер фразы без номера части

    private void done(String id, boolean ok) {
        if (id.equals(current)) { current = null; playing.set(false); }
        act.runOnUiThread(() -> {
            WebView w = act.getBridge().getWebView();
            if (w != null) w.evaluateJavascript("window.atlasSpeechDone&&atlasSpeechDone(" + org.json.JSONObject.quote(id) + "," + ok + ")", null);
        });
    }

    @JavascriptInterface public String has(String lang) {
        init();
        if (!ready) return "wait";
        int r = tts.isLanguageAvailable(Locale.forLanguageTag(lang));
        return r >= TextToSpeech.LANG_AVAILABLE ? "yes" : "no";
    }

    @JavascriptInterface public void speak(String id, String text, String lang) {
        init();
        if (!ready) { waiting = new String[] { id, text, lang }; return; }
        tts.setLanguage(Locale.forLanguageTag(lang));
        current = id;
        playing.set(true);
        // длинный текст — частями: у синтезатора есть предел длины фразы
        int max = Math.max(500, TextToSpeech.getMaxSpeechInputLength() - 100);
        int n = 0;
        for (int i = 0; i < text.length(); n++) {
            int end = Math.min(text.length(), i + max);
            if (end < text.length()) {
                int cut = Math.max(text.lastIndexOf(". ", end), text.lastIndexOf(" ", end));
                if (cut > i) end = cut + 1;
            }
            boolean last = end >= text.length();
            tts.speak(text.substring(i, end), n == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, new Bundle(), id + (last ? "#last" : "#" + n));
            i = end;
        }
        if (n == 0) done(id, true);
    }

    @JavascriptInterface public void stop() {
        current = null;
        if (tts != null && tts.isSpeaking()) tts.stop();
        playing.set(false);
    }

    void shutdown() {
        if (tts != null) tts.shutdown();
        tts = null;
    }
}
