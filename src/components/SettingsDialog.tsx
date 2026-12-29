import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Monitor,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  PROVIDER_PRESETS,
  clearStoredApiKey,
  saveByokConfig,
  testByokConnection,
  validateEndpointUrl,
  type ByokConfig,
  type ProviderPresetId,
} from '../lib/byok';
import type { ColorSchemePreference } from '../hooks/useColorScheme';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  config: ByokConfig;
  onChangeConfig: (next: ByokConfig) => void;
  themePreference: ColorSchemePreference;
  systemScheme: 'light' | 'dark';
  onChangeTheme: (pref: ColorSchemePreference) => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

export function SettingsDialog({
  open,
  onClose,
  config,
  onChangeConfig,
  themePreference,
  systemScheme,
  onChangeTheme,
  canInstallPwa,
  onInstallPwa,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<ByokConfig>(config);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Mandatory Safari fallback for <dialog closedby="any"> light-dismiss behavior.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleNativeClose = () => {
      onClose();
    };
    dialog.addEventListener('close', handleNativeClose);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => dialog.removeEventListener('close', handleNativeClose);
    }

    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };

    dialog.addEventListener('click', handleBackdropClick);
    return () => {
      dialog.removeEventListener('close', handleNativeClose);
      dialog.removeEventListener('click', handleBackdropClick);
    };
  }, [onClose]);

  const activePreset = PROVIDER_PRESETS.find((p) => p.id === draft.preset) ?? PROVIDER_PRESETS[0];
  const urlValidation = validateEndpointUrl(draft.baseUrl);

  function selectPreset(id: ProviderPresetId) {
    const preset = PROVIDER_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setTestResult(null);
    setDraft((prev) => ({
      ...prev,
      preset: id,
      baseUrl: id === 'custom' ? prev.baseUrl : preset.baseUrl,
      model: id === 'custom' ? prev.model : preset.defaultModel,
    }));
  }

  function handleSave() {
    saveByokConfig(draft);
    onChangeConfig(draft);
    setTestResult({ ok: true, text: '设置已保存到当前浏览器本地。' });
  }

  function handleClearKey() {
    clearStoredApiKey();
    const cleared = { ...draft, apiKey: '' };
    setDraft(cleared);
    saveByokConfig(cleared);
    onChangeConfig(cleared);
    setTestResult({ ok: true, text: '已清除本地保存的 API Key。' });
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const sample = await testByokConnection(draft);
      saveByokConfig(draft);
      onChangeConfig(draft);
      setTestResult({ ok: true, text: `连接成功！测试词 "remarkable" → ${sample}` });
    } catch (error) {
      setTestResult({
        ok: false,
        text: error instanceof Error ? error.message : '连接测试失败，请检查配置。',
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      id="settings-dialog"
      className="settings-dialog"
      aria-labelledby="settings-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-surface">
        <div className="dialog-header">
          <div>
            <h2 id="settings-dialog-title">设置 · API 与安全</h2>
            <p className="dialog-sub">零后端纯前端运行 · 密钥与词库仅保存在你的浏览器本地</p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="关闭设置"
            onClick={() => dialogRef.current?.close()}
          >
            <X size={20} />
          </button>
        </div>

        <div className="dialog-body">
          <section className="settings-section" aria-labelledby="byok-heading">
            <div className="section-heading">
              <KeyRound size={16} />
              <h3 id="byok-heading">自带 AI API（BYOK，可选）</h3>
            </div>
            <p className="settings-note">
              不填 API Key 也可以免费学习内置词组、导入词表、手动填写或用免费英英词典查单词。配置自己的 Key
              后，支持批量 AI 生成中文或英文释义。
            </p>

            <div className="preset-grid" role="group" aria-label="AI 服务商预设">
              {PROVIDER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={draft.preset === preset.id ? 'preset-pill active' : 'preset-pill'}
                  onClick={() => selectPreset(preset.id)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <p className="preset-hint">{activePreset.hint}</p>

            <div className="form-grid">
              <label className="form-field">
                <span>API Base URL（仅允许 HTTPS 或本机 Ollama）</span>
                <input
                  type="url"
                  value={draft.baseUrl}
                  placeholder="https://api.openai.com/v1"
                  onChange={(e) => {
                    setTestResult(null);
                    setDraft((p) => ({ ...p, baseUrl: e.target.value }));
                  }}
                />
                {!urlValidation.ok && draft.baseUrl.trim() && (
                  <small className="field-error">{urlValidation.error}</small>
                )}
              </label>

              <label className="form-field">
                <span>Model 名称</span>
                <input
                  type="text"
                  value={draft.model}
                  placeholder="gpt-4o-mini"
                  onChange={(e) => {
                    setTestResult(null);
                    setDraft((p) => ({ ...p, model: e.target.value }));
                  }}
                />
              </label>

              <label className="form-field">
                <span>API Key {activePreset.keyOptional ? '（本机可留空）' : ''}</span>
                <div className="secret-row">
                  <input
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    value={draft.apiKey}
                    placeholder={activePreset.keyOptional ? '本机 Ollama 通常无需 Key' : 'sk-...'}
                    onChange={(e) => {
                      setTestResult(null);
                      setDraft((p) => ({ ...p, apiKey: e.target.value }));
                    }}
                  />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                    onClick={() => setShowKey((s) => !s)}
                  >
                    {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                  {draft.apiKey && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="清除已保存的 API Key"
                      title="清除已保存的 API Key"
                      onClick={handleClearKey}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </label>

              <div className="form-row-split">
                <label className="form-field">
                  <span>AI 释义语言</span>
                  <select
                    value={draft.targetLang}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, targetLang: e.target.value === 'en' ? 'en' : 'zh-CN' }))
                    }
                  >
                    <option value="zh-CN">简体中文释义</option>
                    <option value="en">Concise English</option>
                  </select>
                </label>

                <label className="checkbox-card">
                  <input
                    type="checkbox"
                    checked={draft.persistKey}
                    onChange={(e) => setDraft((p) => ({ ...p, persistKey: e.target.checked }))}
                  />
                  <span>
                    <strong>持久保存密钥</strong>
                    <small>{draft.persistKey ? '保存在此设备 localStorage' : '仅本次标签页有效，关闭即销毁'}</small>
                  </span>
                </label>
              </div>
            </div>

            {testResult && (
              <div className={testResult.ok ? 'inline-banner ok' : 'inline-banner error'} role="status">
                {testResult.ok && <CheckCircle2 size={16} />}
                <span>{testResult.text}</span>
              </div>
            )}

            <div className="settings-actions">
              <button type="button" className="secondary" disabled={testing} onClick={() => void handleTest()}>
                {testing ? <LoaderCircle size={16} className="spin" /> : <CheckCircle2 size={16} />}
                {testing ? '正在测试连接…' : '测试连接并保存'}
              </button>
              <button type="button" className="primary" disabled={testing} onClick={handleSave}>
                保存配置
              </button>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="theme-heading">
            <div className="section-heading">
              <Sun size={16} />
              <h3 id="theme-heading">外观主题</h3>
            </div>
            <div className="theme-segmented" role="group" aria-label="外观主题选择">
              <button
                type="button"
                className={themePreference === 'system' ? 'theme-option active' : 'theme-option'}
                onClick={() => onChangeTheme('system')}
              >
                <Monitor size={15} />
                <span>跟随系统（当前{systemScheme === 'dark' ? '深色' : '浅色'}）</span>
              </button>
              <button
                type="button"
                className={themePreference === 'light' ? 'theme-option active' : 'theme-option'}
                onClick={() => onChangeTheme('light')}
              >
                <Sun size={15} />
                <span>浅色</span>
              </button>
              <button
                type="button"
                className={themePreference === 'dark' ? 'theme-option active' : 'theme-option'}
                onClick={() => onChangeTheme('dark')}
              >
                <Moon size={15} />
                <span>深色</span>
              </button>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="security-heading">
            <div className="section-heading">
              <ShieldCheck size={16} />
              <h3 id="security-heading">安装与防劫持安全说明</h3>
            </div>
            <ul className="security-list">
              <li>
                <strong>零后端 / 零外部 CDN：</strong>所有脚本、样式和图标均同源本地打包，无第三方统计与外链脚本。
              </li>
              <li>
                <strong>严格安全头：</strong>启用 HSTS、严格 CSP（禁止内联脚本与外部脚本）、<code>X-Frame-Options: DENY</code>{' '}
                防套壳点击劫持、<code>Referrer-Policy: no-referrer</code>。
              </li>
              <li>
                <strong>离线 PWA 安装：</strong>Chrome / Android 可直接安装应用；iPhone Safari 点底部「分享 →
                添加到主屏幕」。
              </li>
            </ul>
            <div className="settings-footer-links">
              {canInstallPwa && (
                <button type="button" className="secondary" onClick={onInstallPwa}>
                  <Smartphone size={16} />
                  安装到当前设备
                </button>
              )}
              <a
                className="text-link"
                href="https://github.com/yliu0989-ship-it/wordflow-open"
                target="_blank"
                rel="noopener noreferrer"
              >
                查看开源代码（GitHub · MIT）
              </a>
            </div>
          </section>
        </div>
      </div>
    </dialog>
  );
}
