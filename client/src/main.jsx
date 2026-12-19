import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
// apply the saved look before the first paint (no flash). Palettes: aurora · royal · sunset
const root = document.documentElement;
root.dataset.palette = localStorage.getItem('palette') || 'aurora';
root.dataset.theme = localStorage.getItem('theme') || 'dark';
createRoot(document.getElementById('root')).render(<App />);
