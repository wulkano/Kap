import {systemPreferences, shell, dialog, app, desktopCapturer} from 'electron';
import fs from 'fs';
import path from 'path';
const {ensureDockIsShowing} = require('../utils/dock');

let isDialogShowing = false;

const promptSystemPreferences = (options: {message: string; detail: string; systemPreferencesPath: string}) => async ({hasAsked}: {hasAsked?: boolean} = {}) => {
  if (hasAsked || isDialogShowing) {
    return false;
  }

  isDialogShowing = true;
  await ensureDockIsShowing(async () => {
    const {response} = await dialog.showMessageBox({
      type: 'warning',
      buttons: ['Open System Preferences', 'Cancel'],
      defaultId: 0,
      message: options.message,
      detail: options.detail,
      cancelId: 1
    });
    isDialogShowing = false;

    if (response === 0) {
      await openSystemPreferences(options.systemPreferencesPath);
      app.quit();
    }
  });

  return false;
};

export const openSystemPreferences = async (path: string) => shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${path}`);

// Microphone

const getMicrophoneAccess = () => systemPreferences.getMediaAccessStatus('microphone');

const microphoneFallback = promptSystemPreferences({
  message: 'Kap cannot access the microphone.',
  detail: 'Kap requires microphone access to be able to record audio. You can grant this in the System Preferences. Afterwards, launch Kap for the changes to take effect.',
  systemPreferencesPath: 'Privacy_Microphone'
});

export const ensureMicrophonePermissions = async (fallback = microphoneFallback) => {
  const access = getMicrophoneAccess();

  if (access === 'granted') {
    return true;
  }

  if (access !== 'denied') {
    const granted = await systemPreferences.askForMediaAccess('microphone');

    if (granted) {
      return true;
    }

    return fallback({hasAsked: true});
  }

  return fallback();
};

export const hasMicrophoneAccess = () => getMicrophoneAccess() === 'granted';

// Screen Capture (10.15 and newer)

// Prefer Electron's native status check over `mac-screen-capture-permissions`.
// That package ships an Intel-only helper (`screen-capture-permissions`), which
// fails with errno -86 / EBADARCH on Apple Silicon when Rosetta is absent —
// the unhandled rejection users hit when clicking the tray icon.
const getScreenCaptureAccess = () => systemPreferences.getMediaAccessStatus('screen');

const screenCaptureFallback = promptSystemPreferences({
  message: 'Kap cannot record the screen.',
  detail: 'Kap requires screen capture access to be able to record the screen. You can grant this in the System Preferences. Afterwards, launch Kap for the changes to take effect.',
  systemPreferencesPath: 'Privacy_ScreenCapture'
});

export const hasScreenCaptureAccess = () => getScreenCaptureAccess() === 'granted';

// `getMediaAccessStatus` only reads the current status; it does not prompt.
// The first time access is missing, trigger a real capture request so macOS
// shows its permission dialog (same role as CGRequestScreenCaptureAccess in
// the old native helper). Later denials open System Preferences instead.
const requestedAccessMarker = () => path.join(app.getPath('userData'), '.has-app-requested-screen-capture-permissions');

const hasRequestedScreenCaptureAccess = () => {
  try {
    return fs.existsSync(requestedAccessMarker());
  } catch {
    return false;
  }
};

const requestScreenCaptureAccess = () => {
  try {
    fs.writeFileSync(requestedAccessMarker(), '');
  } catch {
    // Marker only tracks whether we already asked; ignore write failures.
  }

  // Not awaited: we care about the permission prompt, not the sources.
  desktopCapturer.getSources({types: ['screen'], thumbnailSize: {width: 0, height: 0}}).catch(() => undefined);
};

export const ensureScreenCapturePermissions = (fallback = screenCaptureFallback) => {
  if (hasScreenCaptureAccess()) {
    return true;
  }

  if (hasRequestedScreenCaptureAccess()) {
    fallback();
  } else {
    requestScreenCaptureAccess();
  }

  return false;
};
