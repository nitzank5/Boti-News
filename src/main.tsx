import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Sources from './Sources';
import Status from './Status';
import { applyFontStep, getFontStep } from './lib/look';
import './index.css';

applyFontStep(getFontStep());

const path = location.pathname.replace(/\/+$/, '');
const Page = path === '/status' ? Status : path === '/sources' ? Sources : App;
if (path === '/status') document.title = 'סטטוס · Boti News';
if (path === '/sources') document.title = 'מקורות · Boti News';

createRoot(document.getElementById('root')!).render(<StrictMode><Page /></StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
