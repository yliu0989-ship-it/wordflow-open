import { useEffect, useRef, useState } from 'react';
import {
  createGamepadReader,
  hasGamepadRumble,
  rumbleKnown,
  selectStudyGamepad,
  type GamepadAction,
  type StudyGamepadLike,
} from '../lib/gamepad';
import { connectDualSenseHid, DualSenseHidRumbler } from '../lib/dualsense-hid';

export function useStudyGamepad(enabled: boolean, onAction: (action: GamepadAction) => boolean) {
  const callback = useRef(onAction);
  const direct = useRef<DualSenseHidRumbler | null>(null);
  const nativePad = useRef<StudyGamepadLike | null>(null);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState('接收器连接手柄后，点击词卡，再按一下手柄按键并松开。');
  const [haptics, setHaptics] = useState('');
  const [directMode, setDirectMode] = useState('');
  const [controllerName, setControllerName] = useState('');
  const [vibrationAvailable, setVibrationAvailable] = useState(false);
  const [lastInput, setLastInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [connectionAttempt, setConnectionAttempt] = useState(0);

  function checkConnection() {
    setLastInput('');
    setHaptics('');
    setTesting(true);
    setConnectionAttempt((n) => n + 1);
  }

  const webHidAvailable = typeof navigator !== 'undefined' && 'hid' in navigator;

  async function connectDirect() {
    try {
      const hid = (navigator as Navigator & { hid?: unknown }).hid;
      const selected = await connectDualSenseHid(hid);
      if (!selected) return;
      await direct.current?.close();
      if (!selected.device.opened) await selected.device.open();
      direct.current = selected;
      setDirectMode(selected.mode === 'bluetooth' ? '蓝牙直连' : 'USB 直连');
      await selected.rumble();
      setHaptics('已发送测试震动；按 R2 会再次震动。');
    } catch (error) {
      setHaptics(error instanceof Error ? `直连失败：${error.message}` : '直连失败，请重新选择手柄。');
    }
  }

  async function testDirect() {
    try {
      await direct.current?.rumble();
      setHaptics('已发送测试震动。');
    } catch (error) {
      setHaptics(error instanceof Error ? `震动发送失败：${error.message}` : '震动发送失败。');
    }
  }

  async function testRumble() {
    if (direct.current?.device.opened) {
      await testDirect();
      return;
    }
    const pad = nativePad.current;
    if (!pad) {
      setHaptics('尚未识别到标准手柄，请先连接接收器并按一下手柄按键。');
      return;
    }
    const ok = await rumbleKnown(pad);
    if (nativePad.current?.id === pad.id && nativePad.current?.index === pad.index) {
      setHaptics(
        ok
          ? '已发送短震动指令；请确认手柄是否有震感。'
          : '当前连接未提供可用震动。请检查手柄震动设置和接收器模式；按键仍可正常背词。',
      );
    }
  }

  useEffect(() => {
    callback.current = onAction;
  }, [onAction]);

  useEffect(() => () => {
    void direct.current?.close();
  }, []);

  useEffect(() => {
    const hid = (navigator as Navigator & { hid?: EventTarget }).hid;
    const disconnect = (event: Event) => {
      const device = (event as Event & { device?: unknown }).device;
      if (direct.current?.device !== device) return;
      const previous = direct.current;
      direct.current = null;
      setDirectMode('');
      setHaptics('手柄已断开，请重新连接。');
      void previous?.close();
    };
    hid?.addEventListener('disconnect', disconnect);
    return () => hid?.removeEventListener('disconnect', disconnect);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      setControllerName('');
      setVibrationAvailable(false);
      setLastInput('');
      setTesting(false);
      return;
    }
    const reader = createGamepadReader();
    let frame = 0;
    let active = true;
    let identity = '';
    const reset = () => reader.reset();

    const poll = () => {
      if (!active) return;
      try {
        const controller = direct.current?.device.opened ? direct.current : null;
        let pads: StudyGamepadLike[] = [];
        let nativeError = false;
        if (!controller) {
          try {
            pads = Array.from(navigator.getGamepads()).filter((p): p is Gamepad => !!p?.connected);
          } catch {
            nativeError = true;
          }
        }
        const pad = controller ? controller.getPad() : selectStudyGamepad(pads, identity);
        nativePad.current = controller ? null : pad || null;
        setConnected(!!pad);
        setControllerName(pad?.id || '');
        setVibrationAvailable(!!pad && (!!controller || hasGamepadRumble(pad)));
        const key = pad ? `${pad.index}:${pad.id}` : '';
        if (key !== identity) {
          identity = key;
          reader.reset();
          setHaptics('');
          setLastInput('');
        }
        setStatus(
          controller
            ? pad
              ? 'PS5 手柄直连按键已就绪'
              : '等待 PS5 手柄按键数据；请松开后再按 L2、R2 或 ×。'
            : nativeError
              ? '浏览器无法读取手柄，请使用 HTTPS 下的 Chrome / Edge，检查权限后重试。'
              : pad
                ? `手柄已连接：${pad.id}`
                : pads.length
                  ? '已检测到手柄，但按键模式不兼容。请切换为标准 PC / XInput 模式后重连。'
                  : '连接标准手柄后，点击词卡，再按一下手柄按键并松开。',
        );
        const editing = document.activeElement?.matches(
          'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="range"]),textarea,select,[contenteditable="true"]',
        );
        if (pad && !document.hasFocus()) setStatus('请点击词卡，让当前页面接收手柄操作。');
        else if (pad && editing) setStatus('正在输入文字，手柄学习操作已暂停。');
        if (!pad || document.hidden || !document.hasFocus() || editing) {
          reader.reset();
        } else {
          const action = reader.read(pad);
          if (action) {
            setLastInput(
              action === 'unknown' ? 'L2 / LT：不认识' : action === 'known' ? 'R2 / RT：认识' : 'A / ×：发音',
            );
          }
          const accepted = action && (testing || callback.current(action));
          if (accepted && action === 'known') {
            const currentKey = key;
            if (controller) {
              void controller
                .rumble()
                .then(() => {
                  if (active && identity === currentKey) setHaptics('已发送直连震动指令。');
                })
                .catch((error) => {
                  if (active && identity === currentKey) {
                    setHaptics(`直连震动失败：${error instanceof Error ? error.message : '请重新连接手柄。'}`);
                  }
                });
            } else {
              void rumbleKnown(pad).then((ok) => {
                if (active && identity === currentKey) {
                  setHaptics(
                    ok
                      ? '已发送 R2 短震动指令。'
                      : '当前连接未提供可用震动；按键操作不受影响。',
                  );
                }
              });
            }
          }
        }
      } catch {
        nativePad.current = null;
        setConnected(false);
        setControllerName('');
        setVibrationAvailable(false);
        setLastInput('');
        reader.reset();
        setStatus('暂时无法读取手柄，请重新连接。');
      }
      frame = requestAnimationFrame(poll);
    };

    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    frame = requestAnimationFrame(poll);
    return () => {
      active = false;
      nativePad.current = null;
      cancelAnimationFrame(frame);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [enabled, testing, connectionAttempt]);

  return {
    status,
    haptics,
    connected,
    controllerName,
    vibrationAvailable,
    lastInput,
    testing,
    checkConnection,
    finishTesting: () => setTesting(false),
    directMode,
    webHidAvailable,
    connectDirect,
    testDirect,
    testRumble,
  };
}
