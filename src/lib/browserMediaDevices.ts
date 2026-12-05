export type BrowserDeviceGroups = {
  videoInputs: MediaDeviceInfo[];
  audioInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
};

/** Keep browser order (including default/communications) and remove exact duplicates. */
export function groupBrowserMediaDevices(list: MediaDeviceInfo[]): BrowserDeviceGroups {
  const result: BrowserDeviceGroups = { videoInputs: [], audioInputs: [], audioOutputs: [] };
  const seen = new Set<string>();
  for (const device of list) {
    const key = `${device.kind}:${device.deviceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (device.kind === 'videoinput') result.videoInputs.push(device);
    if (device.kind === 'audioinput') result.audioInputs.push(device);
    if (device.kind === 'audiooutput') result.audioOutputs.push(device);
  }
  return result;
}

/** A privacy-masked list must not erase the person's saved device choice. */
export function selectEnumeratedDeviceId(wanted: string, list: MediaDeviceInfo[], fallback = '') {
  if (!list.some(device => device.deviceId)) return wanted || fallback;
  if (wanted && list.some(device => device.deviceId === wanted)) return wanted;
  if (fallback && list.some(device => device.deviceId === fallback)) return fallback;
  return list.find(device => device.deviceId)?.deviceId || '';
}
