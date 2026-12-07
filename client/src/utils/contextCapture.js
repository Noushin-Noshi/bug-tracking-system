// Hook console errors globally on app startup
window.__BUGTRACK_ERRORS__ = [];
const origError = console.error;
console.error = (...args) => {
  window.__BUGTRACK_ERRORS__.push({ time: new Date().toISOString(), msg: args.join(' ') });
  origError.apply(console, args);
};

export function captureBrowserContext() {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    screenResolution: `${window.screen.width}x${window.screen.height}`,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    language: navigator.language,
    url: window.location.href,
    consoleErrors: window.__BUGTRACK_ERRORS__.slice(-5),
    capturedAt: new Date().toISOString()
  };
}