import { AnimatePresence, motion } from "framer-motion";
import { Suspense } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { TitleBar } from "@/components/layout/TitleBar";
import { LoadingState } from "@/components/ui/Feedback";
import { ConfirmDialogHost, ToastViewport } from "@/components/ui/Feedback";
import { useProtection, useSettings } from "@/hooks/useAppData";
import { useBackendStatus } from "@/hooks/useBackendStatus";
import { useAppStore } from "@/stores/useAppStore";
import { pageRegistry } from "@/app/routes";

export function AppShell() {
  const currentPage = useAppStore((state) => state.currentPage);
  const Page = pageRegistry[currentPage];
  useBackendStatus();
  useSettings();
  useProtection();

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[var(--bg-app)]">
      <div className="app-backdrop" />
      <TitleBar />
      <div className="relative z-10 flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={currentPage}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="flex min-h-0 flex-1 flex-col"
            >
              <Suspense fallback={<div className="p-7"><LoadingState label="Loading page…" /></div>}>
                <Page />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <ToastViewport />
      <ConfirmDialogHost />
    </div>
  );
}
