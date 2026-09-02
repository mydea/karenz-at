// Must be first: initializes Sentry before App.tsx is evaluated, so the
// react-router wrapper is instrumented (see instrument.ts for the full why).
import './instrument';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import * as Sentry from '@sentry/react';
import App from './App';
import './index.css';

const fallback = (
  <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
    <h1 className="text-2xl font-semibold">Etwas ist schiefgelaufen</h1>
    <p className="text-gray-600">
      Es ist ein unerwarteter Fehler aufgetreten. Bitte laden Sie die Seite neu.
    </p>
    <button
      onClick={() => window.location.reload()}
      className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
    >
      Seite neu laden
    </button>
  </div>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Sentry.ErrorBoundary fallback={fallback}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Sentry.ErrorBoundary>
  </StrictMode>
);
