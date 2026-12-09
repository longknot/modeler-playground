/** Keep usable text until the local font has actually loaded. */
export async function enableUIIcons(): Promise<void> {
  try {
    if (typeof document.fonts?.load !== 'function') return;
    const faces = await document.fonts.load('20px ModelerCodicons');
    if (faces.length > 0 && faces.every(face => face.status === 'loaded')) {
      document.documentElement.classList.add('icons-ready');
    }
  } catch {
    // Blocked or invalid font: retain the original text controls.
  }
}
