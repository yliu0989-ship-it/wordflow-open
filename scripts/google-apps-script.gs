/**
 * WordFlow Open -> Google Drive (Google Sheets) 自动同步接收器
 *
 * 1 分钟一次性配置步骤：
 * 1. 打开 Google Drive 里的表格「WordFlow Open 巡检、修改与用户反馈记录」。
 * 2. 顶部菜单点击「扩展程序 → Apps Script」，把本文件全部内容粘贴进去并保存。
 * 3. 在 Apps Script 左侧「项目设置（齿轮图标）→ 脚本属性」添加一个属性：
 *      属性名: WEBHOOK_SECRET
 *      属性值: 你自己随便生成的长随机密码（例如 32 位字母数字）
 * 4. 点击右上角「部署 → 新建部署」：
 *      类型选「Web 应用」
 *      执行身份选「我」
 *      谁可以访问选「任何人」（接口内部会严格校验 WEBHOOK_SECRET，无密钥全部拒绝）
 * 5. 复制生成的 Web 应用 URL（以 /exec 结尾），到 GitHub 仓库
 *    yliu0989-ship-it/wordflow-open -> Settings -> Secrets and variables -> Actions
 *    添加两个 Repository Secrets：
 *      GDRIVE_WEBHOOK_URL    = 刚才复制的 Web 应用 URL
 *      GDRIVE_WEBHOOK_SECRET = 刚才设置的 WEBHOOK_SECRET
 */

const ALLOWED_SHEETS = ['巡检日志', '项目修改记录', 'GitHub用户反馈'];

function sanitizeCell(value) {
  const str = String(value == null ? '' : value).slice(0, 1000);
  // Prevent Google Sheets formula injection from untrusted GitHub issue/PR text.
  return /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const expectedSecret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET') || '';

    if (!expectedSecret || payload.secret !== expectedSecret) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' })).setMimeType(
        ContentService.MimeType.JSON,
      );
    }

    if (ALLOWED_SHEETS.indexOf(payload.sheet) === -1 || !Array.isArray(payload.rows) || payload.rows.length === 0) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Invalid payload' })).setMimeType(
        ContentService.MimeType.JSON,
      );
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(payload.sheet);
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Sheet not found' })).setMimeType(
        ContentService.MimeType.JSON,
      );
    }

    const safeRows = payload.rows.slice(0, 50).map(function (row) {
      return Array.isArray(row) ? row.map(sanitizeCell) : [sanitizeCell(row)];
    });

    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, safeRows.length, safeRows[0].length).setValues(safeRows);

    return ContentService.createTextOutput(JSON.stringify({ ok: true, appended: safeRows.length })).setMimeType(
      ContentService.MimeType.JSON,
    );
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err && err.message ? err.message : err) }),
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
