/**
 * Platform bridge for JERIL&JERIL STUDIO Android APK.
 * Falls back cleanly to standard browser/Electron behavior when running on web or desktop.
 */

export function isAndroidApp() {
  return typeof window !== 'undefined' && Boolean(window.JerilAndroidBridge);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function saveBlobFile(blob, fileName, mimeType = 'application/octet-stream') {
  if (!blob) throw new Error('Empty file blob');

  if (isAndroidApp() && typeof window.JerilAndroidBridge.saveBase64File === 'function') {
    const base64 = await blobToBase64(blob);
    const savedMsg = window.JerilAndroidBridge.saveBase64File(base64, fileName, mimeType);
    return { platform: 'android', location: savedMsg || fileName };
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { platform: 'web', location: fileName };
}

export function triggerPrint() {
  if (isAndroidApp() && typeof window.JerilAndroidBridge.printPage === 'function') {
    window.JerilAndroidBridge.printPage();
    return;
  }
  window.print();
}
