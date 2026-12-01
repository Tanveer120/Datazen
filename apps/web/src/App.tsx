import AppRouter from "./router";

import { ToastContainer } from "./components/ui/ToastContainer";

export default function App() {
  return (
    <div className="min-h-screen bg-surface-paper font-body">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[9999] focus:px-4 focus:py-2 focus:bg-ink-dark focus:text-surface-paper focus:rounded-md focus:font-bold focus:shadow-[4px_4px_0_var(--sketch-border-dark)]"
      >
        Skip to main content
      </a>
      <div id="main-content">
        <AppRouter />
      </div>
      <ToastContainer />
    </div>
  );
}
