export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    // Revoke later: revoking synchronously can cancel the download.
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }
}

interface SaveFilePickerWindow {
  showSaveFilePicker?: (opts: {
    suggestedName: string
    startIn: string
    types: Array<{ description: string; accept: Record<string, string[]> }>
  }) => Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }>
}

/** Ask where to save BEFORE generating (the picker needs the click's user
 *  activation, and generation can take a while). Starts in the browser's
 *  Downloads folder with the file name filled in. Returns:
 *  - a handle: write the finished blob with writeToHandle()
 *  - 'cancelled': the user closed the picker — abort the export
 *  - null: picker unavailable (Firefox/Safari/headless) — use downloadBlob. */
export async function pickSaveHandle(filename: string, mime: string): Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> } | 'cancelled' | null> {
  const w = window as unknown as SaveFilePickerWindow
  if (typeof w.showSaveFilePicker !== 'function') return null
  const ext = filename.includes('.') ? `.${filename.split('.').pop()}` : ''
  try {
    return await w.showSaveFilePicker({
      suggestedName: filename,
      startIn: 'downloads',
      types: [{ description: '3D print file', accept: { [mime]: [ext] } }],
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    return null
  }
}

export async function writeToHandle(handle: { createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }, blob: Blob): Promise<void> {
  const writable = await handle.createWritable()
  await writable.write(blob)
  await writable.close()
}
