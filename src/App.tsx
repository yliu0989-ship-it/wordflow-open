import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookText,
  Check,
  Download,
  Headphones,
  KeyRound,
  Layers,
  LoaderCircle,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  advance,
  createDemoDeck,
  isValidDeck,
  parseLines,
  reconcileQueue,
  type Card,
  type Deck,
} from './lib/study';
import { readOffline, writeOffline } from './lib/offline';
import {
  generateMeaningsByok,
  isByokConfigured,
  loadByokConfig,
  lookupFreeDictionary,
  type ByokConfig,
} from './lib/byok';
import { useStudyGamepad } from './hooks/useStudyGamepad';
import { useColorScheme } from './hooks/useColorScheme';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import {
  isAndroidNativeTtsAvailable,
  nativeTtsSpeak,
  nativeTtsStop,
  onNativeTtsEvent,
  type NativeTtsEvent,
} from './lib/native-tts';
import { SettingsDialog } from './components/SettingsDialog';
import { GamepadPanel } from './components/GamepadPanel';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const STORAGE_KEY = 'wordflow-open.decks.v1';
const uid = () => crypto.randomUUID();

type View = 'library' | 'study' | 'import' | 'edit';
type SoundPhase = 'idle' | 'starting' | 'playing' | 'finished' | 'error';

export default function App() {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState('first');
  const [view, setView] = useState<View>('library');
  const [revealed, setRevealed] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [raw, setRaw] = useState('');
  const [name, setName] = useState('');
  const [draft, setDraft] = useState<Card[]>([]);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [search, setSearch] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [byok, setByok] = useState<ByokConfig>(() => loadByokConfig());
  const [soundPhase, setSoundPhase] = useState<SoundPhase>('idle');
  const [soundMessage, setSoundMessage] = useState('');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  const { preference: themePreference, systemScheme, setPreference: setThemePreference } = useColorScheme();

  const lock = useRef(0);
  const generating = useRef(false);
  const playback = useRef(0);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const soundStartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeSoundWord = useRef('');
  const speechActivated = useRef(false);
  const speakingRef = useRef(false);
  const nativeTtsHandler = useRef<((event: NativeTtsEvent) => void) | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const backupFileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isAndroidNativeTtsAvailable()) return;
    let active = true;
    let handle: { remove: () => Promise<void> } | null = null;
    void onNativeTtsEvent((event) => {
      if (active) nativeTtsHandler.current?.(event);
    })
      .then((h) => {
        if (!active) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => {
        // Ignore if native listener registration fails outside Android APK.
      });
    return () => {
      active = false;
      nativeTtsHandler.current = null;
      if (handle) void handle.remove();
    };
  }, []);

  const deck = decks.find((d) => d.id === selected) || decks[0];
  const card = deck?.cards.find((c) => c.id === deck.queue[0]);
  const done = deck ? deck.cards.length - deck.queue.length : 0;
  const aiReady = isByokConfigured(byok);

  const clearSoundStartTimer = useCallback(() => {
    if (soundStartTimer.current !== null) clearTimeout(soundStartTimer.current);
    soundStartTimer.current = null;
  }, []);

  const releaseSound = useCallback(() => {
    clearSoundStartTimer();
    speakingRef.current = false;
    nativeTtsHandler.current = null;
    const previousSpeech = utterance.current;
    utterance.current = null;
    activeSoundWord.current = '';
    if (previousSpeech) {
      previousSpeech.onstart = null;
      previousSpeech.onboundary = null;
      previousSpeech.onend = null;
      previousSpeech.onerror = null;
    }
    if (isAndroidNativeTtsAvailable()) {
      void nativeTtsStop();
    }
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    if (synth && (previousSpeech || synth.speaking || synth.pending)) {
      synth.cancel();
    }
  }, [clearSoundStartTimer]);

  const stopSound = useCallback(() => {
    playback.current++;
    releaseSound();
    setSpeaking(false);
    setSoundPhase('idle');
    setSoundMessage('');
  }, [releaseSound]);

  const failSound = useCallback(
    (message: string) => {
      stopSound();
      setSoundPhase('error');
      setSoundMessage(message);
    },
    [stopSound],
  );

  const patchDeck = useCallback(
    (fn: (d: Deck) => Deck) => {
      if (!deck) return;
      setDecks((ds) => ds.map((d) => (d.id === deck.id ? fn(d) : d)));
    },
    [deck],
  );

  const act = useCallback(
    (action: string) => {
      if (!card || (action === 'unknown' && revealed) || performance.now() - lock.current < 180) {
        return false;
      }
      lock.current = performance.now();
      stopSound();
      if (action === 'unknown') {
        setRevealed(true);
        return true;
      }
      const nextAction = action === 'known' && revealed ? 'next' : action;
      patchDeck((d) => ({ ...d, queue: advance(d.queue, nextAction), started: true }));
      setRevealed(false);
      return true;
    },
    [card, patchDeck, revealed, stopSound],
  );

  const gamepadRef = useRef<{ connected: boolean; controllerName: string; directMode: string }>({
    connected: false,
    controllerName: '',
    directMode: '',
  });

  const speakInBrowser = useCallback(
    (text: string, id: number, allowRecovery = false, retried = false) => {
      let started = false;
      let settled = false;
      const isCurrent = () => id === playback.current && !settled;
      const failed = (message: string, retryable = true) => {
        if (!isCurrent()) return;
        settled = true;
        if (allowRecovery && !retried && retryable) {
          stopSound();
          const nextId = playback.current;
          activeSoundWord.current = text;
          setSoundPhase('starting');
          setSoundMessage('正在重新启动发音…');
          soundStartTimer.current = setTimeout(() => {
            soundStartTimer.current = null;
            if (nextId === playback.current) speakInBrowser(text, nextId, true, true);
          }, 150);
        } else {
          failSound(message);
        }
      };

      const began = () => {
        if (!isCurrent()) return;
        started = true;
        speakingRef.current = true;
        speechActivated.current = true;
        clearSoundStartTimer();
        setSpeaking(true);
        setSoundPhase('playing');
        setSoundMessage('正在朗读…');
      };

      const gp = gamepadRef.current;
      const ps5 =
        gp.connected &&
        (/dualsense|054c.*(?:0ce6|0df2)|(?:0ce6|0df2).*054c/i.test(gp.controllerName) || !!gp.directMode);

      if (isAndroidNativeTtsAvailable()) {
        const utteranceId = String(id);
        nativeTtsHandler.current = (event) => {
          if (event.utteranceId !== utteranceId || !isCurrent()) return;
          if (event.phase === 'start') {
            began();
          } else if (event.phase === 'done') {
            settled = true;
            speakingRef.current = false;
            nativeTtsHandler.current = null;
            clearSoundStartTimer();
            setSpeaking(false);
            activeSoundWord.current = '';
            setSoundPhase('finished');
            setSoundMessage('本次朗读已结束。');
          } else if (event.phase === 'error') {
            if (event.message === 'no-engine') {
              failed(
                '本机未启用系统语音引擎，请在手机「设置 → 无障碍 / 更多设置 → 文字转语音」开启后重试。',
                false,
              );
            } else {
              failed('英语朗读失败，请检查手机媒体音量与系统文字转语音设置。', !started);
            }
          }
        };

        clearSoundStartTimer();
        soundStartTimer.current = setTimeout(() => {
          if (id !== playback.current) return;
          failed('发音没有启动，请检查手机媒体音量与系统文字转语音（TTS）设置后重试。');
        }, 5000);

        void nativeTtsSpeak(text, utteranceId, ps5 ? 0.9 : 1, ps5 ? 1.08 : 1).catch(() => {
          failed('无法启动手机系统语音朗读，请检查系统文字转语音设置。', false);
        });
        return;
      }

      if (!('speechSynthesis' in window)) {
        failSound('当前内置浏览器不支持语音朗读，请改用新版 Chrome / Edge / Safari 浏览器打开。');
        return;
      }

      try {
        const synth = window.speechSynthesis;
        if (id !== playback.current) return;
        const speech = new SpeechSynthesisUtterance(text);
        utterance.current = speech;
        speech.lang = 'en-US';
        speech.volume = 1;
        speech.rate = 1;
        speech.pitch = 1;

        const ios =
          /iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        if (ps5) {
          speech.rate = 0.9;
          speech.pitch = 1.08;
          speech.volume = 0.9;
        }
        if (ps5 && !retried) {
          const voices = synth.getVoices().filter((v) => /^en(?:[-_]|$)/i.test(v.lang));
          const voice = voices.find((v) =>
            /samantha|ava|allison|susan|jenny|aria|zira|hazel|sophie|karen/i.test(v.name),
          );
          if (voice) {
            speech.voice = voice;
            speech.lang = voice.lang;
          }
        } else if (!ios && !retried) {
          const voices = synth.getVoices().filter((v) => /^en(?:[-_]|$)/i.test(v.lang));
          const local = voices.filter((v) => v.localService);
          const voice =
            local.find((v) => /^en[-_]US$/i.test(v.lang)) ||
            local.find((v) => v.default) ||
            local[0] ||
            voices.find((v) => /^en[-_]US$/i.test(v.lang)) ||
            voices.find((v) => v.default) ||
            voices[0];
          if (voice) {
            speech.voice = voice;
            speech.lang = voice.lang;
          }
        }

        speech.onstart = began;
        speech.onboundary = began;
        speech.onend = () => {
          if (!isCurrent()) return;
          if (!started) {
            failed('发音尚未开始就结束了，请再点一次“听发音”。');
            return;
          }
          settled = true;
          speakingRef.current = false;
          clearSoundStartTimer();
          setSpeaking(false);
          utterance.current = null;
          activeSoundWord.current = '';
          setSoundPhase('finished');
          setSoundMessage('本次朗读已结束。');
        };
        speech.onerror = (event) => {
          if (event.error === 'not-allowed') {
            failed('请先点击“听发音”启用声音，再使用自动发音或手柄。', false);
          } else if (event.error === 'canceled' || event.error === 'interrupted') {
            failed('发音被设备中断，请再点一次“听发音”。', !started);
          } else {
            failed('英语朗读失败，请检查设备语音设置后重试。', !started);
          }
        };

        clearSoundStartTimer();
        soundStartTimer.current = setTimeout(() => {
          if (id !== playback.current) return;
          failed('发音没有启动，请再点一次“听发音”并检查设备音量与英语语音包。');
        }, 4000);

        if (synth.paused) synth.resume();
        synth.speak(speech);
      } catch {
        failed('当前设备无法启动英语朗读，请检查系统语音设置。');
      }
    },
    [clearSoundStartTimer, failSound, stopSound],
  );

  const speak = useCallback(
    (targetCard: Card, fromGesture = false) => {
      const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
      if (
        activeSoundWord.current === targetCard.en &&
        (soundStartTimer.current !== null ||
          (isAndroidNativeTtsAvailable() && speakingRef.current) ||
          (utterance.current && (synth?.speaking || synth?.pending)))
      ) {
        if (synth?.paused) synth.resume();
        return;
      }
      stopSound();
      const id = playback.current;
      activeSoundWord.current = targetCard.en;
      setSoundPhase('starting');
      setSoundMessage('正在准备发音…');
      speakInBrowser(targetCard.en, id, fromGesture || speechActivated.current);
    },
    [speakInBrowser, stopSound],
  );

  const gamepad = useStudyGamepad(ready && view === 'study' && !!card && !busy && !settingsOpen, (action) => {
    if (!card) return false;
    if (action === 'speak') {
      speak(card);
      return true;
    }
    return act(action);
  });

  useEffect(() => {
    gamepadRef.current = {
      connected: gamepad.connected,
      controllerName: gamepad.controllerName,
      directMode: gamepad.directMode,
    };
  }, [gamepad.connected, gamepad.controllerName, gamepad.directMode]);

  useEffect(() => {
    let active = true;
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onInstallPrompt);

    void (async () => {
      try {
        const stored = await readOffline<Deck[]>().catch(() => null);
        let legacy: unknown = null;
        try {
          const legacyRaw = localStorage.getItem(STORAGE_KEY);
          legacy = legacyRaw ? (JSON.parse(legacyRaw) as unknown) : null;
        } catch {
          legacy = null;
        }
        const candidate = stored || legacy;
        const next =
          Array.isArray(candidate) && candidate.length > 0 && candidate.every(isValidDeck)
            ? candidate
            : [createDemoDeck()];
        if (active) setDecks(next);
        if (!stored) void writeOffline(next).catch(() => {});
      } catch {
        if (active) setDecks([createDemoDeck()]);
      } finally {
        if (active) setReady(true);
      }
    })();

    return () => {
      active = false;
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
      playback.current++;
      releaseSound();
    };
  }, [releaseSound]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let removed = false;
    let handle: { remove: () => Promise<void> } | null = null;
    void CapacitorApp.addListener('backButton', () => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return;
      }
      if (view !== 'library') {
        if (!busy && !generating.current) setView('library');
        return;
      }
      void CapacitorApp.minimizeApp();
    }).then((listener) => {
      if (removed) void listener.remove();
      else handle = listener;
    });
    return () => {
      removed = true;
      void handle?.remove();
    };
  }, [busy, settingsOpen, view]);

  useEffect(() => {
    if (!ready) return;
    const save = () => {
      let localSaved = false;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(decks));
        localSaved = true;
      } catch {
        // Ignore quota fallback error when IndexedDB succeeds.
      }
      void writeOffline(decks).catch(() => {
        if (!localSaved) setNotice('无法写入离线存储，建议点击右上角导出 JSON 备份。');
      });
    };
    const timer = setTimeout(save, 0);
    window.addEventListener('pagehide', save);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', save);
    };
  }, [decks, ready]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 9000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    stopSound();
    if (view === 'study' && autoSpeak && card) {
      speak(card);
    }
  }, [autoSpeak, card?.id, speak, stopSound, view]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        settingsOpen ||
        view !== 'study' ||
        !card ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target as HTMLElement | null)?.matches('input,textarea,button,select')
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        speak(card, e.isTrusted);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        act(revealed ? 'next' : 'known');
      } else if (e.key === 'ArrowLeft' && !revealed) {
        e.preventDefault();
        act('unknown');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [act, card, revealed, settingsOpen, speak, view]);

  async function handleInstallPwa() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      setNotice('已安装到设备，可像原生应用一样离线打开使用。');
    }
  }

  function startDeck(target: Deck) {
    setSelected(target.id);
    setRevealed(false);
    setView('study');
    if (target.queue.length > 0 && !target.started) {
      setDecks((ds) => ds.map((d) => (d.id === target.id ? { ...d, started: true } : d)));
    }
  }

  function restartDeck() {
    if (!deck) return;
    const reset: Deck = {
      ...deck,
      queue: deck.cards.map((c) => c.id),
      rounds: deck.rounds + 1,
      started: true,
    };
    patchDeck(() => reset);
    setRevealed(false);
  }

  function openImport() {
    if (busy || generating.current) return;
    setRaw('');
    setName('');
    setDraft([]);
    setView('import');
  }

  function openEdit(target: Deck) {
    if (busy || generating.current) return;
    setSelected(target.id);
    setName(target.name);
    setDraft(target.cards.map((c) => ({ ...c })));
    setConfirmRemove(false);
    setView('edit');
  }

  function addDraftCard() {
    if (busy || generating.current) return;
    if (draft.length >= 200) {
      setNotice('每组最多 200 个词，请另外新建词组。');
      return;
    }
    setDraft((cs) => [...cs, { id: uid(), en: '', zh: '' }]);
  }

  function previewImport() {
    try {
      const rows = parseLines(raw);
      if (!rows.length) throw new Error('请先输入单词或短语。');
      if (rows.length > 200) throw new Error('每组最多 200 个词，请分组导入。');
      setDraft(rows.map((c) => ({ ...c, id: uid() })));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '词表格式无法解析。');
    }
  }

  async function generateByokMeanings() {
    if (busy || generating.current) return;
    if (!aiReady) {
      setNotice('请先在“设置”中填写你自己的 AI API Key（仅存在本机浏览器）。');
      setSettingsOpen(true);
      return;
    }
    if (!navigator.onLine) {
      setNotice('AI 补全需要联网；已有词书仍可完全离线学习，也可手动填写释义。');
      return;
    }
    if (draft.length > 200) {
      setNotice('每组最多 200 个词，请分组导入。');
      return;
    }
    const missing = draft.filter((c) => !c.zh.trim());
    if (!missing.length) {
      setNotice('释义已齐全，无需调用 AI。');
      return;
    }
    if (missing.some((c) => !c.en.trim() || c.en.trim().length > 120 || !/[a-z]/i.test(c.en))) {
      setNotice('请先填写需要补全的英文单词或短语（每条最多 120 个字符）。');
      return;
    }

    const uniqueWords = [...new Map(missing.map((c) => [c.en.trim().toLowerCase(), c.en.trim()])).values()];
    generating.current = true;
    let updated = [...draft];
    try {
      for (let i = 0; i < uniqueWords.length; i += 100) {
        const batch = uniqueWords.slice(i, i + 100);
        setBusy(`AI 正在补全 ${i + 1}–${i + batch.length} / ${uniqueWords.length} 条释义…`);
        const meanings = await generateMeaningsByok(byok, batch);
        const map = new Map(batch.map((w, idx) => [w.toLowerCase(), meanings[idx]]));
        updated = updated.map((c) =>
          !c.zh.trim() && map.has(c.en.trim().toLowerCase())
            ? { ...c, zh: map.get(c.en.trim().toLowerCase())! }
            : c,
        );
        setDraft(updated);
      }
      setNotice('释义已补全，请检查后保存词组。');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'AI 补全失败，未自动重试。');
    } finally {
      generating.current = false;
      setBusy('');
    }
  }

  async function fillWithFreeDictionary() {
    if (busy || generating.current) return;
    if (!navigator.onLine) {
      setNotice('查询免费英英词典需要联网；也可直接手动填写。');
      return;
    }
    const missingSingleWords = draft.filter(
      (c) => !c.zh.trim() && c.en.trim() && !/\s/.test(c.en.trim()) && /[a-z]/i.test(c.en),
    );
    if (!missingSingleWords.length) {
      setNotice('免费英英词典仅支持空白释义的单个英文单词；短语请使用自带 AI Key 或手动填写。');
      return;
    }
    generating.current = true;
    let updated = [...draft];
    let matched = 0;
    try {
      for (let i = 0; i < missingSingleWords.length; i++) {
        const target = missingSingleWords[i];
        setBusy(`免费英英词典查询 ${i + 1} / ${missingSingleWords.length}…`);
        try {
          const def = await lookupFreeDictionary(target.en);
          if (def) {
            matched++;
            updated = updated.map((c) => (c.id === target.id && !c.zh.trim() ? { ...c, zh: def } : c));
            setDraft(updated);
          }
        } catch {
          // Skip individual misses cleanly.
        }
      }
      setNotice(
        matched > 0
          ? `免费词典已补全 ${matched} 个单词的英英释义，请检查后保存。`
          : '未查到对应单词的免费释义，可手动填写或配置自己的 AI API。',
      );
    } finally {
      generating.current = false;
      setBusy('');
    }
  }

  function saveDeck() {
    if (busy || generating.current) return;
    if (!draft.length) {
      setNotice('请至少添加一个单词；如不需要这个词组，可选择删除整个词组。');
      return;
    }
    if (
      draft.length > 200 ||
      draft.some((c) => !c.en.trim() || c.en.trim().length > 120 || !/[a-z]/i.test(c.en) || !c.zh.trim())
    ) {
      setNotice('请补全英文和释义；每组最多 200 个词，每条英文最多 120 个字符。');
      return;
    }
    const cards = draft.map((c) => ({ ...c, en: c.en.trim(), zh: c.zh.trim() }));
    if (view === 'edit' && deck) {
      patchDeck((d) => ({
        ...d,
        name: name.trim() || d.name,
        cards,
        queue: reconcileQueue(d.cards, cards, d.queue),
      }));
    } else {
      const nextDeck: Deck = {
        id: uid(),
        name: name.trim() || '我的新词组',
        cards,
        queue: cards.map((c) => c.id),
        rounds: 0,
        started: false,
      };
      setDecks((ds) => [...ds, nextDeck]);
      setSelected(nextDeck.id);
    }
    setView('library');
    setNotice('词组已保存；新增或修改的英文已加入学习队列。');
  }

  async function readImportFile(file?: File) {
    if (!file) return;
    if (file.size > 1_000_000) {
      setNotice('请使用小于 1 MB 的文本或 CSV 文件。');
      return;
    }
    setRaw(await file.text());
    setDraft([]);
    if (!name) setName(file.name.replace(/\.[^.]+$/, ''));
  }

  function exportBackup() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(decks, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = '词间-词库与进度.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function restoreBackup(file?: File) {
    if (!file) return;
    try {
      if (file.size > 5_000_000) throw new Error();
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!Array.isArray(parsed) || !parsed.length || !parsed.every(isValidDeck)) throw new Error();
      setDecks((prev) => [
        ...prev,
        ...parsed.map((d) => ({ ...d, id: uid(), name: `${d.name} · 恢复` })),
      ]);
      setNotice('已恢复为新词组（兼容原版词间 JSON 备份），原词组保留不变。');
    } catch {
      setNotice('请使用词间导出的 JSON 备份文件。');
    }
  }

  const totalCards = decks.reduce((n, d) => n + d.cards.length, 0);
  const totalKnown = decks.reduce((n, d) => n + d.cards.length - d.queue.length, 0);
  const filteredDecks = decks.filter((d) => d.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="app-shell">
      <header className="header">
        <button className="brand" disabled={!!busy} onClick={() => setView('library')}>
          <span className="brand-icon">
            <Layers size={21} />
          </span>
          <span>
            词间<small>WORDFLOW OPEN</small>
          </span>
        </button>

        <nav aria-label="主导航">
          <button
            className={view === 'library' ? 'nav active' : 'nav'}
            disabled={!!busy}
            onClick={() => setView('library')}
          >
            我的词库
          </button>
          <button
            className={view === 'import' ? 'nav active' : 'nav'}
            disabled={!!busy}
            onClick={openImport}
          >
            导入单词
          </button>
        </nav>

        <div className="header-right">
          <span className="local-label" title="数据与密钥完全保存在此设备，无后台服务器">
            <ShieldCheck size={14} />
            本地离线 · 零后端
          </span>
          {installPrompt && !isStandalone && (
            <button
              type="button"
              className="chip-button"
              onClick={() => void handleInstallPwa()}
              title="安装为独立应用（支持离线打开）"
            >
              <Smartphone size={15} />
              <span>安装应用</span>
            </button>
          )}
          <button
            type="button"
            className={aiReady ? 'chip-button configured' : 'chip-button'}
            onClick={() => setSettingsOpen(true)}
            aria-label="打开 AI 与外观设置"
          >
            <Settings size={15} />
            <span>{aiReady ? 'AI 已配置' : '配置 API'}</span>
          </button>
        </div>
      </header>

      {notice && (
        <div className="toast" role="status" aria-live="polite">
          <span>{notice}</span>
          <button type="button" aria-label="关闭提示" onClick={() => setNotice('')}>
            <X size={16} />
          </button>
        </div>
      )}

      {!ready ? (
        <main className="loading">
          <LoaderCircle className="spin" />
          正在打开词库…
        </main>
      ) : view === 'library' ? (
        <main className="library">
          <div className="title-row">
            <p className="sub">词库与密钥仅存在你的设备，离线可用。</p>
            <button type="button" className="primary" onClick={openImport}>
              <Plus size={19} />
              新建词组
            </button>
          </div>

          <section className="stats" aria-label="学习概览">
            <div>
              <span>我的单词与短语</span>
              <strong>
                {totalCards}
                <small>个</small>
              </strong>
            </div>
            <div>
              <span>本轮已认识</span>
              <strong>
                {totalKnown}
                <small>个</small>
              </strong>
            </div>
            <div>
              <span>学习方式</span>
              <strong className="stat-text">看英文 · 想释义</strong>
            </div>
            <div className="stats-note">
              <Headphones size={22} />
              <p>
                读一遍，想一想。
                <br />
                用自己的节奏记住它。
              </p>
            </div>
          </section>

          <div className="section-row">
            <h2>
              我的词组 <span>{decks.length}</span>
            </h2>
            <div className="library-tools">
              <input
                aria-label="搜索词组"
                placeholder="搜索词组…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button
                type="button"
                className="icon-button"
                aria-label="导出词库与进度"
                title="导出 JSON 备份（兼容原版词间）"
                onClick={exportBackup}
              >
                <Download size={18} />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="恢复备份"
                title="导入 JSON 备份（兼容原版词间）"
                onClick={() => backupFileInput.current?.click()}
              >
                <Upload size={18} />
              </button>
              <input
                ref={backupFileInput}
                hidden
                type="file"
                accept=".json"
                onChange={(e) => {
                  void restoreBackup(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <div className="deck-grid">
            {filteredDecks.map((d, index) => {
              const knownCount = d.cards.length - d.queue.length;
              return (
                <article className="deck" key={d.id}>
                  <div className="deck-top">
                    <span className={index % 2 ? 'deck-icon peach' : 'deck-icon'}>
                      <BookOpen size={22} />
                    </span>
                    <span className="tag">{d.id === 'first' ? '体验词组' : '个人词组'}</span>
                    <button
                      type="button"
                      className="text-button edit"
                      disabled={!!busy}
                      aria-label={`管理${d.name}中的单词`}
                      title="添加、编辑或删除单词"
                      onClick={() => openEdit(d)}
                    >
                      <Pencil size={15} />
                      管理单词
                    </button>
                  </div>
                  <h3>{d.name}</h3>
                  <p className="deck-meta">
                    {d.cards.length} 个单词与短语 ·{' '}
                    {d.queue.length === 0 ? '本轮已完成' : d.started ? '学习进行中' : '准备好就开始'}
                  </p>
                  <progress
                    className="progress-bar"
                    value={knownCount}
                    max={d.cards.length}
                    aria-label={`${d.name} 学习进度`}
                  />
                  <div className="deck-progress">
                    <span>已认识 {knownCount}</span>
                    <span>{d.cards.length}</span>
                  </div>
                  <button
                    type="button"
                    disabled={!!busy}
                    className="deck-start"
                    onClick={() => startDeck(d)}
                  >
                    <span>
                      {!d.queue.length ? '查看完成' : d.started ? '继续学习' : '开始学习'}
                    </span>
                    <ArrowRight size={17} />
                  </button>
                </article>
              );
            })}

            <button type="button" className="new-deck" onClick={openImport}>
              <span>
                <Plus size={24} />
              </span>
              <strong>装进新的词语</strong>
              <p>粘贴英文、导入 CSV，或用自己的 AI Key 批量生成释义</p>
            </button>
          </div>

          <div className="bottom-note">
            <Sparkles size={16} />
            <span>
              认识即完成，不认识会在 3 个词后再次出现。支持 Safari / Chrome 添加到主屏幕，断网也能正常背词。
            </span>
          </div>
        </main>
      ) : view === 'study' && deck ? (
        <main className="study">
          <div className="study-top">
            <button type="button" className="text-button" disabled={!!busy} onClick={() => setView('library')}>
              <ArrowLeft size={17} />
              返回词库
            </button>
            <span className="study-deck-name">{deck.name}</span>
            <label className="auto">
              <input type="checkbox" checked={autoSpeak} onChange={(e) => setAutoSpeak(e.target.checked)} />
              自动发音
            </label>
          </div>

          <div className="study-progress">
            <span>
              本组学习 <b>{done}</b> / {deck.cards.length}
            </span>
            <span>还剩 {deck.queue.length} 个</span>
          </div>
          <progress
            className="progress-bar"
            value={done}
            max={deck.cards.length}
            aria-label="当前词组学习进度"
          />

          {card ? (
            <>
              <section className="flashcard" aria-label="学习卡片">
                <div className="card-label">
                  {revealed ? '再认识它一次' : '想一想，这个词是什么意思？'}
                </div>
                <div className="word-area">
                  <h1 className={card.en.length > 25 ? 'long-word' : ''}>{card.en}</h1>
                  <button
                    type="button"
                    className={speaking ? 'pronounce playing' : 'pronounce'}
                    onClick={(e) => speak(card, e.isTrusted)}
                    aria-label={`播放 ${card.en} 的发音`}
                    aria-describedby="pronunciation-status"
                  >
                    <Volume2 size={21} />
                    <span>
                      {speaking ? '正在朗读' : soundPhase === 'starting' ? '准备发音…' : '听发音'}
                    </span>
                  </button>
                  <p
                    id="pronunciation-status"
                    className={`pronunciation-status ${soundPhase}`}
                    role="status"
                    aria-live="polite"
                  >
                    {soundMessage || '点击“听发音”使用本机英语语音朗读。'}
                  </p>
                  {revealed && (
                    <div className="meaning" aria-live="polite">
                      {card.zh}
                    </div>
                  )}
                </div>
                <div className="card-footer">
                  {revealed ? '看一看，读一遍。稍后我们再见。' : '不必急着回答，给自己一点回忆的时间。'}
                </div>
              </section>

              <div className="answer-actions">
                {revealed ? (
                  <button type="button" className="primary next" onClick={() => act('next')}>
                    下一个
                    <ArrowRight size={20} />
                  </button>
                ) : (
                  <>
                    <button type="button" className="unknown" onClick={() => act('unknown')}>
                      <RotateCcw size={20} />
                      不认识
                      <span>显示释义</span>
                    </button>
                    <button type="button" className="known" onClick={() => act('known')}>
                      <Check size={22} />
                      认识
                      <span>本轮完成</span>
                    </button>
                  </>
                )}
              </div>

              <p className="keyboard-hint">电脑快捷键：← 不认识 · → 认识 / 下一个 · 空格 听发音</p>
              <GamepadPanel gamepad={gamepad} revealed={revealed} />
            </>
          ) : (
            <section className="completion">
              <div className="complete-icon">
                <Check size={40} />
              </div>
              <div className="eyebrow">A LITTLE MORE FAMILIAR</div>
              <h1>过完一遍不算记会，能流畅反应一组词的意思才是成功</h1>
              <p>{deck.cards.length} 个单词与短语，已经完成本轮学习。</p>
              <button type="button" className="primary" disabled={!!busy} onClick={restartDeck}>
                <RotateCcw size={18} />
                重新开始这一组
              </button>
              <button type="button" className="text-button" disabled={!!busy} onClick={() => setView('library')}>
                回到我的词库
                <ArrowRight size={16} />
              </button>
            </section>
          )}
        </main>
      ) : (
        <main className="import-page">
          <button type="button" className="text-button" disabled={!!busy} onClick={() => setView('library')}>
            <ArrowLeft size={17} />
            返回词库
          </button>
          <div className="eyebrow">YOUR WORDS, YOUR PACE</div>
          <h1>{view === 'edit' ? '整理这一组词语' : '把想记住的，放进来。'}</h1>
          <p className="sub">单词或短语都可以。每一行，都是一张新的卡片。</p>

          <div className="import-panel">
            <fieldset className="editor-fields" disabled={!!busy}>
              <label className="field-label" htmlFor="deck-name">
                词组名称
              </label>
              <input
                id="deck-name"
                className="name-input"
                value={name}
                maxLength={60}
                placeholder="例如：工作里用得上的表达"
                onChange={(e) => setName(e.target.value)}
              />

              {view === 'import' && !draft.length ? (
                <>
                  <div className="section-row">
                    <label className="field-label" htmlFor="words-input">
                      英文单词与短语
                    </label>
                    <button type="button" className="text-button" onClick={() => fileInput.current?.click()}>
                      <Upload size={15} />
                      导入 TXT / CSV
                    </button>
                    <input
                      ref={fileInput}
                      hidden
                      type="file"
                      accept=".txt,.csv,.tsv"
                      onChange={(e) => {
                        void readImportFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </div>
                  <textarea
                    id="words-input"
                    value={raw}
                    onChange={(e) => setRaw(e.target.value)}
                    placeholder={
                      'take your time\nremarkable\nlook forward to\n\n也可附上释义（Tab / 逗号 / 竖线分隔）：\nkeep in mind\t记住；牢记'
                    }
                  />
                  <p className="input-note">
                    每行一个英文。已有中文或英文释义时，用 Tab、逗号或竖线分隔。重复条目会自动合并。
                  </p>
                  <button type="button" className="primary" onClick={previewImport}>
                    预览卡片
                    <ArrowRight size={18} />
                  </button>
                </>
              ) : (
                <>
                  <div className="section-row">
                    <h2>
                      卡片预览 <span>{draft.length}</span>
                    </h2>
                    {view === 'import' && (
                      <button type="button" className="text-button" onClick={() => setDraft([])}>
                        返回输入
                      </button>
                    )}
                  </div>
                  <p className="input-note">
                    可随时添加、修改或移除单词。保存后，新增或替换的英文会加入学习队列，其余进度保留。
                  </p>

                  <div className="draft-list">
                    {!draft.length && <p className="input-note">还没有单词，点击下方“添加单词”开始。</p>}
                    {draft.map((c, index) => (
                      <div className="draft-row" key={c.id}>
                        <span>{String(index + 1).padStart(2, '0')}</span>
                        <input
                          aria-label={`第${index + 1}张英文`}
                          placeholder="输入英文单词或短语"
                          value={c.en}
                          maxLength={120}
                          onChange={(e) =>
                            setDraft((cs) => cs.map((x) => (x.id === c.id ? { ...x, en: e.target.value } : x)))
                          }
                        />
                        <input
                          aria-label={`第${index + 1}张释义`}
                          value={c.zh}
                          maxLength={300}
                          placeholder="手动填写，或点击下方 AI / 免费词典补全"
                          onChange={(e) =>
                            setDraft((cs) => cs.map((x) => (x.id === c.id ? { ...x, zh: e.target.value } : x)))
                          }
                        />
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`移除 ${c.en || '当前行'}`}
                          onClick={() => setDraft((cs) => cs.filter((x) => x.id !== c.id))}
                        >
                          <X size={17} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="draft-tools">
                    <button
                      type="button"
                      className="text-button"
                      disabled={draft.length >= 200}
                      onClick={addDraftCard}
                    >
                      <Plus size={16} />
                      添加单词
                    </button>
                    <span>{draft.length} / 200</span>
                  </div>

                  <div className="byok-callout">
                    <KeyRound size={16} />
                    <div>
                      <strong>
                        {aiReady
                          ? `已就绪：使用你自己的 ${byok.model}（直连服务商，不经过第三方后端）`
                          : '尚未配置 AI API Key（不影响手动填词、免费英英查词和离线学习）'}
                      </strong>
                      <p>AI 仅补全空白条目，每批最多 100 个词，绝不自动重试扣费。</p>
                    </div>
                    <button type="button" className="text-button" onClick={() => setSettingsOpen(true)}>
                      {aiReady ? '修改配置' : '配置 API'}
                    </button>
                  </div>

                  <div className="import-actions">
                    {draft.some((c) => !c.zh.trim()) && (
                      <>
                        <button
                          type="button"
                          className="ghost-btn"
                          disabled={!!busy}
                          onClick={() => void fillWithFreeDictionary()}
                        >
                          <BookText size={17} />
                          免费查英英词典（免 Key）
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          disabled={!!busy}
                          onClick={() => void generateByokMeanings()}
                        >
                          {busy ? <LoaderCircle className="spin" size={17} /> : <Sparkles size={17} />}
                          {busy || 'AI 补全释义（BYOK）'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="primary"
                      disabled={!!busy || !draft.length}
                      onClick={saveDeck}
                    >
                      <Check size={18} />
                      保存词组
                    </button>
                  </div>
                </>
              )}

              {view === 'edit' && deck && (
                <div className="delete-deck">
                  {confirmRemove ? (
                    <>
                      <span>确定删除整个词组？</span>
                      <button
                        type="button"
                        onClick={() => {
                          const remaining = decks.filter((d) => d.id !== deck.id);
                          const nextList = remaining.length ? remaining : [createDemoDeck()];
                          setDecks(nextList);
                          setSelected(nextList[0].id);
                          setConfirmRemove(false);
                          setView('library');
                        }}
                      >
                        确定删除
                      </button>
                      <button type="button" onClick={() => setConfirmRemove(false)}>
                        取消
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmRemove(true)}>
                      <Trash2 size={15} />
                      删除这个词组
                    </button>
                  )}
                </div>
              )}
            </fieldset>
          </div>

          <div className="bottom-note">
            <ShieldCheck size={16} />
            <span>所有词库数据仅存于当前设备 IndexedDB；支持随时导出 JSON 备份，无需账号登录。</span>
          </div>
        </main>
      )}

      <footer>
        <span>词间 Open · 每一次遇见，都更熟悉一点。</span>
        <span>
          Zero-Backend Local-First PWA ·{' '}
          <a
            href="https://github.com/yliu0989-ship-it/wordflow-open"
            target="_blank"
            rel="noopener noreferrer"
          >
            MIT Open Source
          </a>
        </span>
      </footer>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={byok}
        onChangeConfig={setByok}
        themePreference={themePreference}
        systemScheme={systemScheme}
        onChangeTheme={setThemePreference}
        canInstallPwa={!!installPrompt && !isStandalone}
        onInstallPwa={() => void handleInstallPwa()}
      />
    </div>
  );
}
