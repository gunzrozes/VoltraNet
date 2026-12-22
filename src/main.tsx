import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import {initPWAInstallCapture} from './hooks/usePWAInstall';
import App from './App.tsx';
import './index.css';

initPWAInstallCapture();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisterError() {
      // ignore SW registration failure in restricted preview frames
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
