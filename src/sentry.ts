import { useEffect } from 'react';
import * as Sentry from '@sentry/react';
import {
  createRoutesFromChildren,
  matchRoutes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';

/**
 * Initializes Sentry error monitoring, performance tracing and session replay.
 *
 * The DSN is read from `VITE_SENTRY_DSN`. When it is not set (e.g. local
 * development without a DSN configured) Sentry stays disabled and the app runs
 * unchanged.
 */
export function initSentry(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;

  if (!dsn) {
    return;
  }

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    integrations: [
      Sentry.reactRouterV6BrowserTracingIntegration({
        useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes,
      }),
      Sentry.replayIntegration({
        // Mask text/inputs by default to avoid leaking user data (salaries,
        // due dates etc. entered on this site).
        maskAllText: true,
        maskAllInputs: true,
        blockAllMedia: true,
      }),
    ],
    // Performance tracing: capture 100% of transactions in dev, 10% in prod.
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    // Session Replay: record 10% of all sessions, and 100% of sessions with an error.
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
  });
}
