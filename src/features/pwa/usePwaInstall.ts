import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __kbDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __kbPwaListenersBound?: boolean;
  }
}

export function bindGlobalPwaInstallListeners(): void {
  if (typeof window === 'undefined' || window.__kbPwaListenersBound) return;
  window.__kbPwaListenersBound = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__kbDeferredInstallPrompt = e as BeforeInstallPromptEvent;
    window.dispatchEvent(new CustomEvent('kb:pwa-prompt'));
  });
  window.addEventListener('appinstalled', () => {
    window.__kbDeferredInstallPrompt = null;
    window.dispatchEvent(new CustomEvent('kb:pwa-installed'));
  });
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const matchMediaStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  return matchMediaStandalone || iosStandalone;
}

function detectIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isWebKit = /WebKit/i.test(ua);
  const isOtherIosBrowser = /CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua);
  return isIos && isWebKit && !isOtherIosBrowser;
}

function detectInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /FBAN|FBAV|Instagram|WhatsApp|Line\/|Twitter|LinkedInApp|wv\)|; wv\)/i.test(ua);
}

function detectAndroid(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

export interface PwaInstallState {
  isInstalled: boolean;
  isIosSafari: boolean;
  isAndroid: boolean;
  isInAppBrowser: boolean;
  canPromptInstall: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

export function usePwaInstall(): PwaInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? (window.__kbDeferredInstallPrompt ?? null) : null
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(detectStandalone);
  const [isIosSafari] = useState<boolean>(detectIosSafari);
  const [isAndroid] = useState<boolean>(detectAndroid);
  const [isInAppBrowser] = useState<boolean>(detectInAppBrowser);

  useEffect(() => {
    bindGlobalPwaInstallListeners();
    setDeferredPrompt(window.__kbDeferredInstallPrompt ?? null);

    const syncPrompt = () => {
      setDeferredPrompt(window.__kbDeferredInstallPrompt ?? null);
    };
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      window.__kbDeferredInstallPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      window.__kbDeferredInstallPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const mq = window.matchMedia('(display-mode: standalone)');
    const onModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('kb:pwa-prompt', syncPrompt);
    window.addEventListener('kb:pwa-installed', onInstalled);
    mq.addEventListener('change', onModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('kb:pwa-prompt', syncPrompt);
      window.removeEventListener('kb:pwa-installed', onInstalled);
      mq.removeEventListener('change', onModeChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    const prompt = window.__kbDeferredInstallPrompt ?? deferredPrompt;
    if (!prompt) return 'unavailable' as const;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    window.__kbDeferredInstallPrompt = null;
    setDeferredPrompt(null);
    if (outcome === 'accepted') {
      setIsInstalled(true);
    }
    return outcome;
  }, [deferredPrompt]);

  return {
    isInstalled,
    isIosSafari,
    isAndroid,
    isInAppBrowser,
    canPromptInstall: !isInstalled && deferredPrompt !== null,
    promptInstall,
  };
}
