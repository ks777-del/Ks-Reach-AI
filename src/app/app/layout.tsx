import type { ReactNode } from "react";
import { AppNav } from "./nav";
import { Toaster } from "@/components/ui";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grain min-h-screen bg-cream lg:pl-[248px]">
      <AppNav />
      <main className="mx-auto max-w-[1400px] px-4 pb-20 pt-6 sm:px-8 lg:pt-10">{children}</main>
      <Toaster />
    </div>
  );
}
