import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/playfair-display/700-italic.css'; // shop fascias and the Métro sign
import '@fontsource/bebas-neue/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/quicksand/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import './styles.css';
import App from './App';
import { sfx } from './game/sfx';

// Neon signs and decals are drawn into canvases, so their fonts must be ready first.
Promise.allSettled([
  document.fonts.load('700 100px Quicksand'),
  document.fonts.load('700 80px "DM Sans"'),
  document.fonts.load('italic 700 64px "Playfair Display"'),
  document.fonts.load('400 40px "Bebas Neue"'),
]).then(() => {
  sfx.init();
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
});
