/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Sentry DSN. When unset, Sentry stays disabled. */
  readonly VITE_SENTRY_DSN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
