const DEVICE_ID_KEY = 'mf_device_id';

export function getDeviceId(): string {
  try {
    let deviceId = localStorage.getItem(DEVICE_ID_KEY);
    if (!deviceId) {
      deviceId = crypto.randomUUID();
      localStorage.setItem(DEVICE_ID_KEY, deviceId);
    }
    return deviceId;
  } catch {
    // Fallback for private browsing or disabled localStorage
    return crypto.randomUUID();
  }
}
