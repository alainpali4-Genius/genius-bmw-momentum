'use client';

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { MobileHeader } from "@/components/layout/mobile-header";
import { BottomNav } from "@/components/layout/bottom-nav";

// Modo temporal: la aplicación funciona sin autenticación.
// Para restaurar el acceso privado, cambiar a false y recuperar las reglas privadas.
const PUBLIC_ACCESS_MODE = true;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === "/login" || pathname === "/register";

  useEffect(() => {
    if (PUBLIC_ACCESS_MODE && isLogin) router.replace("/");
  }, [isLogin, router]);

  if (PUBLIC_ACCESS_MODE && isLogin) {
    return <div className="flex h-screen items-center justify-center bg-white"><div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-[#0066b3]"/></div>;
  }

  return (
    <SidebarProvider defaultOpen={true}>
      <div className="flex h-screen w-full overflow-hidden">
        <div className="hidden md:flex shrink-0 h-full border-r bg-secondary"><AppSidebar /></div>
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          <MobileHeader />
          <main className="flex-1 overflow-hidden relative bg-[#f4f7fa] pb-24 md:pb-0">{children}</main>
          <BottomNav />
        </div>
      </div>
    </SidebarProvider>
  );
}
