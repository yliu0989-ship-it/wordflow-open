#!/usr/bin/env python3
"""Configure the generated Capacitor Android project with custom icons,
Android 11+ TTS package visibility, and the native Android TextToSpeech plugin."""

import shutil
from pathlib import Path

APP_PACKAGE = "io.github.yliu0989.wordflowopen"
JAVA_DIR = Path("android/app/src/main/java/io/github/yliu0989/wordflowopen")
MANIFEST_PATH = Path("android/app/src/main/AndroidManifest.xml")
RES_DIR = Path("android/app/src/main/res")

MAIN_ACTIVITY_JAVA = f"""package {APP_PACKAGE};

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {{
    @Override
    public void onCreate(Bundle savedInstanceState) {{
        registerPlugin(WordFlowTtsPlugin.class);
        super.onCreate(savedInstanceState);
    }}
}}
"""

WORDFLOW_TTS_PLUGIN_JAVA = f"""package {APP_PACKAGE};

import android.media.AudioAttributes;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

@CapacitorPlugin(name = "WordFlowTts")
public class WordFlowTtsPlugin extends Plugin {{
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private TextToSpeech tts;
    private boolean initialized = false;
    private boolean initFailed = false;
    private PendingRequest pending = null;

    private static class PendingRequest {{
        final String text;
        final float rate;
        final float pitch;
        final String utteranceId;

        PendingRequest(String text, float rate, float pitch, String utteranceId) {{
            this.text = text;
            this.rate = rate;
            this.pitch = pitch;
            this.utteranceId = utteranceId;
        }}
    }}

    @Override
    public void load() {{
        mainHandler.post(this::initEngine);
    }}

    @Override
    protected void handleOnDestroy() {{
        mainHandler.post(() -> {{
            pending = null;
            if (tts != null) {{
                try {{
                    tts.stop();
                    tts.shutdown();
                }} catch (Exception ignored) {{
                }}
                tts = null;
            }}
            initialized = false;
        }});
    }}

    private void initEngine() {{
        if (tts != null && !initFailed) {{
            return;
        }}
        if (tts != null) {{
            try {{
                tts.shutdown();
            }} catch (Exception ignored) {{
            }}
            tts = null;
        }}
        initialized = false;
        initFailed = false;

        tts = new TextToSpeech(getContext().getApplicationContext(), status -> mainHandler.post(() -> {{
            if (status != TextToSpeech.SUCCESS || tts == null) {{
                initFailed = true;
                initialized = false;
                PendingRequest req = pending;
                pending = null;
                if (req != null) {{
                    emitEvent(req.utteranceId, "error", "no-engine");
                }}
                return;
            }}

            configureEngine(tts);
            initialized = true;
            initFailed = false;

            PendingRequest req = pending;
            pending = null;
            if (req != null) {{
                speakNow(req);
            }}
        }}));
    }}

    private void configureEngine(TextToSpeech engine) {{
        try {{
            engine.setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            );
        }} catch (Exception ignored) {{
        }}

        // Prefer US English, then generic English / UK English.
        // On Chinese OEM ROMs (MIUI/HyperOS, HarmonyOS, ColorOS, OriginOS),
        // bilingual built-in engines may report missing US data even though
        // they still pronounce English words cleanly using the default locale.
        Locale[] candidates = new Locale[] {{ Locale.US, Locale.ENGLISH, Locale.UK }};
        for (Locale locale : candidates) {{
            try {{
                int availability = engine.isLanguageAvailable(locale);
                if (availability >= TextToSpeech.LANG_AVAILABLE) {{
                    engine.setLanguage(locale);
                    break;
                }}
            }} catch (Exception ignored) {{
            }}
        }}

        engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {{
            @Override
            public void onStart(String utteranceId) {{
                emitEvent(utteranceId, "start", "");
            }}

            @Override
            public void onDone(String utteranceId) {{
                emitEvent(utteranceId, "done", "");
            }}

            @Override
            @Deprecated
            public void onError(String utteranceId) {{
                emitEvent(utteranceId, "error", "speak-error");
            }}

            @Override
            public void onError(String utteranceId, int errorCode) {{
                emitEvent(utteranceId, "error", "code:" + errorCode);
            }}
        }});
    }}

    private void speakNow(PendingRequest req) {{
        if (tts == null || !initialized) {{
            emitEvent(req.utteranceId, "error", "no-engine");
            return;
        }}
        try {{
            tts.setSpeechRate(Math.max(0.5f, Math.min(2.0f, req.rate)));
            tts.setPitch(Math.max(0.5f, Math.min(2.0f, req.pitch)));
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f);
            int res = tts.speak(req.text, TextToSpeech.QUEUE_FLUSH, params, req.utteranceId);
            if (res == TextToSpeech.ERROR) {{
                emitEvent(req.utteranceId, "error", "speak-failed");
            }}
        }} catch (Exception ex) {{
            emitEvent(req.utteranceId, "error", "exception");
        }}
    }}

    private void emitEvent(String utteranceId, String phase, String message) {{
        JSObject data = new JSObject();
        data.put("utteranceId", utteranceId != null ? utteranceId : "");
        data.put("phase", phase);
        data.put("message", message != null ? message : "");
        notifyListeners("ttsEvent", data);
    }}

    @PluginMethod
    public void speak(PluginCall call) {{
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {{
            call.resolve();
            return;
        }}
        float rate = call.getFloat("rate", 1.0f);
        float pitch = call.getFloat("pitch", 1.0f);
        String utteranceId = call.getString("utteranceId", "0");
        PendingRequest req = new PendingRequest(text.trim(), rate, pitch, utteranceId);

        mainHandler.post(() -> {{
            if (initialized && tts != null) {{
                speakNow(req);
            }} else {{
                pending = req;
                if (tts == null || initFailed) {{
                    initEngine();
                }}
            }}
        }});
        call.resolve();
    }}

    @PluginMethod
    public void stop(PluginCall call) {{
        mainHandler.post(() -> {{
            pending = null;
            if (tts != null) {{
                try {{
                    tts.stop();
                }} catch (Exception ignored) {{
                }}
            }}
        }});
        call.resolve();
    }}
}}
"""


def apply_icons() -> None:
    icon512 = Path("public/icon-512.png")
    icon192 = Path("public/icon-192.png")
    for mipmap in RES_DIR.glob("mipmap-*"):
        if not mipmap.is_dir():
            continue
        for target in ("ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"):
            p = mipmap / target
            if p.exists():
                src = icon512 if ("xxxhdpi" in mipmap.name or "xxhdpi" in mipmap.name) else icon192
                shutil.copyfile(src, p)

    bg_xml = RES_DIR / "values" / "ic_launcher_background.xml"
    if bg_xml.exists():
        bg_xml.write_text(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<resources>\n'
            '    <color name="ic_launcher_background">#2E6558</color>\n'
            '</resources>\n',
            encoding="utf-8",
        )


def patch_manifest_for_tts() -> None:
    if not MANIFEST_PATH.exists():
        raise FileNotFoundError(f"Missing {MANIFEST_PATH}")
    xml = MANIFEST_PATH.read_text(encoding="utf-8")
    if "android.intent.action.TTS_SERVICE" not in xml:
        queries_block = (
            "\n    <queries>\n"
            "        <intent>\n"
            '            <action android:name="android.intent.action.TTS_SERVICE" />\n'
            "        </intent>\n"
            "    </queries>\n"
        )
        if "</manifest>" not in xml:
            raise RuntimeError("Invalid AndroidManifest.xml: missing </manifest>")
        xml = xml.replace("</manifest>", queries_block + "</manifest>", 1)
        MANIFEST_PATH.write_text(xml, encoding="utf-8")


def write_native_tts_plugin() -> None:
    JAVA_DIR.mkdir(parents=True, exist_ok=True)
    (JAVA_DIR / "WordFlowTtsPlugin.java").write_text(WORDFLOW_TTS_PLUGIN_JAVA, encoding="utf-8")
    (JAVA_DIR / "MainActivity.java").write_text(MAIN_ACTIVITY_JAVA, encoding="utf-8")


def main() -> None:
    apply_icons()
    patch_manifest_for_tts()
    write_native_tts_plugin()
    print("Configured Android icons, TTS manifest queries, and WordFlowTtsPlugin successfully.")


if __name__ == "__main__":
    main()
