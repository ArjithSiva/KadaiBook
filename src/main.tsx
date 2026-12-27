import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { bindGlobalPwaInstallListeners } from './features/pwa/usePwaInstall';
import './index.css';
import { App } from './App';

bindGlobalPwaInstallListeners();

// Lightweight mobile pinch-zoom guard (never blocks single-finger scrolling or print views).
if (typeof document !== 'undefined') {
  const preventPinch = (e: Event) => {
    if (window.location.pathname.endsWith('/print')) return;
    e.preventDefault();
  };

  document.addEventListener('gesturestart', preventPinch, { passive: false });
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1 && !window.location.pathname.endsWith('/print')) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  // Suppress accidental context menus on app chrome/buttons/images (keep inputs & selectable copy fields working).
  document.addEventListener('contextmenu', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest('input, textarea, select, [contenteditable="true"], .kb-selectable')
    ) {
      return;
    }
    if (target.closest('button, nav, header, aside, img')) {
      e.preventDefault();
    }
  });
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);
