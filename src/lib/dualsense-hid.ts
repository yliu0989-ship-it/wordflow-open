import type { StudyGamepadLike } from './gamepad';

const SONY = 0x054c;
const PRODUCTS = [0x0ce6, 0x0df2];

export type DualSenseMode = 'usb' | 'bluetooth';

interface HidCollectionLike {
  usagePage: number;
  usage: number;
  inputReports: Array<{ items: Array<{ reportSize: number; reportCount: number }> }>;
}

export interface HidDeviceLike {
  vendorId: number;
  productId: number;
  opened: boolean;
  collections?: HidCollectionLike[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  addEventListener(type: string, listener: (event: { reportId: number; data: DataView }) => void): void;
  removeEventListener(type: string, listener: (event: { reportId: number; data: DataView }) => void): void;
}

export function parseDualSenseInput(
  mode: DualSenseMode,
  reportId: number,
  data: DataView | null | undefined,
): StudyGamepadLike | null {
  let l2: number;
  let r2: number;
  let face: number;
  let shoulders: number;
  if (mode === 'usb' && reportId === 0x01 && data?.byteLength === 63) {
    l2 = 4;
    r2 = 5;
    face = 7;
    shoulders = 8;
  } else if (mode === 'bluetooth' && reportId === 0x31 && data?.byteLength === 77) {
    l2 = 5;
    r2 = 6;
    face = 8;
    shoulders = 9;
  } else if (mode === 'bluetooth' && reportId === 0x01 && data?.byteLength === 9) {
    l2 = 7;
    r2 = 8;
    face = 4;
    shoulders = 5;
  } else {
    return null;
  }
  const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false }));
  const cross = !!(data.getUint8(face) & 0x20);
  buttons[0] = { value: cross ? 1 : 0, pressed: cross };
  buttons[6] = { value: data.getUint8(l2) / 255, pressed: !!(data.getUint8(shoulders) & 0x04) };
  buttons[7] = { value: data.getUint8(r2) / 255, pressed: !!(data.getUint8(shoulders) & 0x08) };
  return { connected: true, mapping: 'standard', id: 'DualSense WebHID', index: -1, buttons };
}

export function connectionType(device: HidDeviceLike): DualSenseMode | null {
  for (const collection of device.collections || []) {
    if (collection.usagePage !== 1 || collection.usage !== 5) continue;
    const bits = Math.max(
      0,
      ...collection.inputReports.map((report) =>
        report.items.reduce((sum, item) => sum + item.reportSize * item.reportCount, 0),
      ),
    );
    if (bits === 616) return 'bluetooth';
    if (bits === 504) return 'usb';
  }
  return null;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function rumbleReport(mode: DualSenseMode, sequence: number, strength: number) {
  const bluetooth = mode === 'bluetooth';
  const reportId = bluetooth ? 0x31 : 0x02;
  const bytes = new Uint8Array(bluetooth ? 77 : 47);
  const offset = bluetooth ? 2 : 0;
  if (bluetooth) {
    bytes[0] = (sequence & 15) << 4;
    bytes[1] = 0x10;
  }
  bytes[offset] = 0x03;
  bytes[offset + 2] = strength;
  bytes[offset + 3] = strength;
  if (bluetooth) {
    const checksum = crc32(Uint8Array.from([0xa2, reportId, ...bytes.subarray(0, 73)]));
    new DataView(bytes.buffer).setUint32(73, checksum, true);
  }
  return { reportId, bytes };
}

export class DualSenseHidRumbler {
  device: HidDeviceLike;
  mode: DualSenseMode;
  sequence = 1;
  pending: Promise<void> = Promise.resolve();
  stopTimer: ReturnType<typeof setTimeout> | null = null;
  input: StudyGamepadLike | null = null;
  private onInput: (event: { reportId: number; data: DataView }) => void;

  constructor(device: HidDeviceLike, mode: DualSenseMode) {
    this.device = device;
    this.mode = mode;
    this.onInput = (event) => {
      if (!this.device.opened) return;
      const state = parseDualSenseInput(this.mode, event.reportId, event.data);
      if (state) this.input = state;
    };
    this.device.addEventListener('inputreport', this.onInput);
  }

  getPad(): StudyGamepadLike | null {
    return this.device.opened ? this.input : null;
  }

  write(strength: number): Promise<void> {
    const report = rumbleReport(this.mode, this.sequence++, strength);
    this.pending = this.pending
      .catch(() => {})
      .then(() => this.device.sendReport(report.reportId, report.bytes));
    return this.pending;
  }

  async rumble(): Promise<void> {
    if (this.stopTimer !== null) clearTimeout(this.stopTimer);
    await this.write(90);
    this.stopTimer = setTimeout(() => {
      void this.write(0).catch(() => {});
    }, 120);
  }

  async close(): Promise<void> {
    if (this.stopTimer !== null) clearTimeout(this.stopTimer);
    this.device.removeEventListener('inputreport', this.onInput);
    this.input = null;
    try {
      if (this.device.opened) {
        await this.write(0);
        await this.device.close();
      }
    } catch {
      // Ignore close errors on disconnect.
    }
  }
}

export async function connectDualSenseHid(hid: unknown): Promise<DualSenseHidRumbler | null> {
  const api = hid as {
    requestDevice?: (options: { filters: Array<{ vendorId: number; productId: number }> }) => Promise<HidDeviceLike[]>;
  } | null;
  if (!api?.requestDevice) {
    throw new Error('此浏览器不支持 WebHID，请用最新版 Edge 或 Chrome。');
  }
  const devices = await api.requestDevice({
    filters: PRODUCTS.map((productId) => ({ vendorId: SONY, productId })),
  });
  const device = devices[0];
  if (!device) return null;
  if (device.vendorId !== SONY || !PRODUCTS.includes(device.productId)) {
    throw new Error('请选择 PS5 DualSense 手柄。');
  }
  const mode = connectionType(device);
  if (!mode) throw new Error('无法识别这只手柄的 USB 或蓝牙报告格式。');
  if (!device.opened) await device.open();
  return new DualSenseHidRumbler(device, mode);
}
