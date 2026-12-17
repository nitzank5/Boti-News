import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Status from './Status';
import './index.css';

const isStatus = location.pathname.replace(/\/+$/, '') === '/status';
if (isStatus) document.title = 'סטטוס · Boti News';

createRoot(document.getElementById('root')!).render(<StrictMode>{isStatus ? <Status /> : <App />}</StrictMode>);
