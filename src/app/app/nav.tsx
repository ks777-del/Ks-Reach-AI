"use client";

import { BarChart3, CalendarClock, Clapperboard, Library, Link2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Logo } from "@/components/ui";

const items = [
  { href: "/app", label: "Studio", icon: Clapperboard, color: "bg-butter" },
  { href: "/app/library", label: "Clip Library", icon: Library, color: "bg-mint" },
  { href: "/app/scheduler", label: "Scheduler", icon: CalendarClock, color: "bg-pink" },
  { href: "/app/accounts", label: "Accounts", icon: Link2, color: "bg-lilac" },
  { href: "/app/insights", label: "Insights", icon: BarChart3, color: "bg-sky" },
];

export function AppNav() {
  const path = usePathname();
  useEffect(() => {
    const tick = () => fetch("/api/posts/tick", { method: "POST" }).catch(() => {});
    tick();
    const id = setInterval(tick, 20000);
    return () => clearInterval(id);
  }, []);
  const active = (h: string) => (h === "/app" ? path === "/app" || path.startsWith("/app/projects") || path.startsWith("/app/clips") : path.startsWith(h));
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-50 hidden w-[248px] flex-col border-r-2 border-ink bg-paper p-5 lg:flex">
        <Link href="/" className="mb-8 block"><Logo /></Link>
        <nav className="flex flex-col gap-2">
          {items.map((it) => {
            const on = active(it.href);
            return (
              <Link
                key={it.href}
                href={it.href}
                className={`group flex items-center gap-3 rounded-2xl border-2 px-3 py-2.5 font-display font-bold transition-all ${
                  on ? "border-ink bg-ink text-cream shadow-[3px_3px_0_#FF5A36]" : "border-transparent hover:border-ink hover:bg-cream"
                }`}
              >
                <span className={`grid h-8 w-8 place-items-center rounded-lg border-2 border-ink text-ink transition-transform group-hover:rotate-6 ${it.color}`}>
                  <it.icon size={16} />
                </span>
                {it.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto rounded-2xl border-2 border-ink bg-butter p-4">
          <div className="display text-lg font-extrabold leading-tight">Post once.<br />Show up everywhere.</div>
          <p className="mt-1 text-xs opacity-75">Connect accounts and schedule clips straight from the editor.</p>
          <Link href="/app/accounts" className="btn btn-sm mt-3 w-full bg-paper">Connect accounts</Link>
        </div>
      </aside>
      <header className="sticky top-0 z-50 flex items-center gap-3 overflow-x-auto border-b-2 border-ink bg-paper px-4 py-3 lg:hidden">
        <Link href="/"><Logo size={30} text={false} /></Link>
        {items.map((it) => (
          <Link
            key={it.href}
            href={it.href}
            className={`chip shrink-0 !px-3 !py-1.5 !text-sm ${active(it.href) ? "!bg-ink !text-cream" : ""}`}
          >
            <it.icon size={14} /> {it.label}
          </Link>
        ))}
      </header>
    </>
  );
}
