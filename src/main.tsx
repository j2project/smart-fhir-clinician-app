import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { begin } from './launch';
import { keepTabApart } from './links';
import { CrashScreen, initTheme } from './system';
import './system/system.css';
import './app.css';

initTheme();
keepTabApart();
// “Back” can bring a page back as it was, with the records of an earlier visit. It starts again instead.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});

// Once, outside React: a sign-in code can be used only one time.
const start = begin();
const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <CrashScreen>
        <App start={start} />
      </CrashScreen>
    </StrictMode>,
  );
