import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Status from './Status';
import { applyFontStep, getFontStep } from './lib/look';
import './index.css';

applyFontStep(getFontStep());

const isStatus = location.pathname.replace(/\/+$/, '') === '/status';
if (isStatus) document.title = 'סטטוס · Boti News';

createRoot(document.getElementById('root')!).render(<StrictMode>{isStatus ? <Status /> : <App />}</StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
