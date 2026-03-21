declare global {
  interface Window {
    electronAPI: { platform: string }
  }
}

const info = document.getElementById('info')
if (info) {
  info.textContent = `Platform: ${window.electronAPI?.platform ?? 'unknown (not in Electron)'}`
}
