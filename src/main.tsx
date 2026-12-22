import {createRoot} from 'react-dom/client';
import {initPWAInstallCapture} from './hooks/usePWAInstall';
import {initAutoUpdater} from './lib/autoUpdater';
import App from './App.tsx';
import './index.css';

initPWAInstallCapture();
initAutoUpdater();

createRoot(document.getElementById('root')!).render(<App />);
