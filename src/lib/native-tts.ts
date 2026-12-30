import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativeTtsEvent {
  utteranceId: string;
  phase: 'start' | 'done' | 'error';
  message: string;
}

interface WordFlowTtsPluginInterface {
  speak(options: {
    text: string;
    rate?: number;
    pitch?: number;
    utteranceId: string;
  }): Promise<void>;
  stop(): Promise<void>;
  addListener(
    eventName: 'ttsEvent',
    listenerFunc: (event: NativeTtsEvent) => void,
  ): Promise<PluginListenerHandle>;
}

const WordFlowTts = registerPlugin<WordFlowTtsPluginInterface>('WordFlowTts');

export function isAndroidNativeTtsAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function nativeTtsSpeak(
  text: string,
  utteranceId: string,
  rate = 1,
  pitch = 1,
): Promise<void> {
  await WordFlowTts.speak({ text, rate, pitch, utteranceId });
}

export async function nativeTtsStop(): Promise<void> {
  try {
    await WordFlowTts.stop();
  } catch {
    // Ignore stop errors when plugin is idle or unavailable.
  }
}

export function onNativeTtsEvent(
  listener: (event: NativeTtsEvent) => void,
): Promise<PluginListenerHandle> {
  return WordFlowTts.addListener('ttsEvent', listener);
}
