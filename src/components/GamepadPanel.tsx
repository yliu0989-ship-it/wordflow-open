import { Gamepad2 } from 'lucide-react';
import type { useStudyGamepad } from '../hooks/useStudyGamepad';

interface GamepadPanelProps {
  gamepad: ReturnType<typeof useStudyGamepad>;
  revealed: boolean;
}

export function GamepadPanel({ gamepad, revealed }: GamepadPanelProps) {
  return (
    <details className="gamepad-drawer" open={gamepad.connected || gamepad.testing || undefined}>
      <summary>
        <Gamepad2 size={16} />
        <span>
          手柄背词支持（{gamepad.connected ? `已连接：${gamepad.controllerName || '标准手柄'}` : '未连接 · 点击展开'}）
        </span>
      </summary>
      <div className="gamepad-drawer-body">
        <section className="gamepad-connection" aria-label="手柄连接与按键测试">
          <strong>飞智接收器 / Xbox / PS5 标准手柄</strong>
          <p role="status">
            {gamepad.connected ? '● 已识别手柄' : '○ 尚未识别到兼容手柄'}
            {gamepad.controllerName && <span className="gamepad-device">{gamepad.controllerName}</span>}
          </p>
          <p>
            {!gamepad.connected
              ? '连接手柄后点击词卡，按一下手柄按键并松开即可识别。'
              : gamepad.vibrationAvailable
                ? '检测到震动接口；可通过下方按钮确认震感。'
                : '当前连接未提供网页震动接口，按键背词仍可正常使用。'}
          </p>
          <div className="gamepad-direct">
            <button type="button" onClick={gamepad.checkConnection}>
              检查手柄连接 / 测试按键
            </button>
            {gamepad.testing && (
              <button type="button" onClick={gamepad.finishTesting}>
                结束测试，开始背词
              </button>
            )}
            <button type="button" disabled={!gamepad.connected} onClick={() => void gamepad.testRumble()}>
              测试手柄震动
            </button>
          </div>
          {gamepad.testing && (
            <p className="gamepad-test-note">
              按键测试中：L2、R2、A 只显示检测结果，不答题、不改变进度；R2 会发送测试震动。
            </p>
          )}
          <p role="status">最近检测：{gamepad.lastInput || '等待按下 L2、R2 或 A'}</p>
        </section>

        <p role="status" className="gamepad-status-line">
          {gamepad.status}
          {gamepad.haptics && ` · ${gamepad.haptics}`}
        </p>
        <p className="gamepad-keys">
          <kbd>L2</kbd> 不认识 · 显示释义 <span>·</span> <kbd>R2</kbd>{' '}
          {revealed ? '下一个 · 保留复习' : '认识'} + 震动 <span>·</span> <kbd>A / ×</kbd> 发音
        </p>

        {gamepad.webHidAvailable && (
          <details className="gamepad-direct">
            <summary>PS5 DualSense 直连选项（WebHID）</summary>
            <button type="button" onClick={() => void gamepad.connectDirect()}>
              {gamepad.directMode ? `已连接：${gamepad.directMode} · 重新选择` : '连接 PS5 手柄震动'}
            </button>
            {gamepad.directMode && (
              <button type="button" onClick={() => void gamepad.testDirect()}>
                测试直连震动
              </button>
            )}
          </details>
        )}
      </div>
    </details>
  );
}
