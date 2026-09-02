// Side-effecting Sentry bootstrap.
//
// This module MUST be imported before any module that calls Sentry's router
// wrappers at module-evaluation time (e.g. `App.tsx`, which runs
// `wrapReactRouterRouting(Routes)` at the top level). ES module imports are
// hoisted and fully evaluated before the importing module's body runs, so
// calling `initSentry()` from a function body in `main.tsx` would run too late:
// the router wrapper's `setup()` (which registers the useLocation /
// useNavigationType hooks) would not have run yet, the wrapper would silently
// fall back to the un-instrumented `Routes`, and navigation spans would never
// be created.
//
// Importing this module first guarantees `Sentry.init()` (and the browser
// tracing integration's `setup()`) has completed before `App.tsx` is evaluated.
import { initSentry } from './sentry';

initSentry();
