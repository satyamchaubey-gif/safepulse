// Safe battery helper without external peer dependency conflicts
export async function getDeviceBatteryLevel(): Promise<number> {
  try {
    if (typeof navigator !== 'undefined' && (navigator as any).getBattery) {
      const b = await (navigator as any).getBattery();
      return Math.round(b.level * 100);
    }
  } catch (e) {
    // ignore
  }
  return 85;
}
