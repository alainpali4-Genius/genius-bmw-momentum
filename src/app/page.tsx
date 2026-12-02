'use client';

import { useMemo } from "react";
import { Car, MapPin, Package, CalendarCheck, Clock3, ArrowUpRight, Plus, Warehouse, Truck, KeyRound, LayoutGrid, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useFirestore, useCollection } from "@/firebase";
import { collection, query } from "firebase/firestore";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getVehicleColor } from "./showroom/page";
import { suggestedMotor } from "@/lib/vehicle-constants";

const norm = (value: unknown) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const isDemo = (v: any) => norm(v.tipoLogistico).includes("demo") || norm(v.ubicacion) === "demo en uso";
const isDelivered = (v: any) => norm(v.estado) === "entregado" || norm(v.ubicacion) === "entregado";
const isCeded = (v: any) => [v.estado, v.ubicacion, v.categoria, v.categoriaStock, v.categoriaComercial, v.cedidoTipo].some(value => norm(value).includes("cedido"));
const isStockLocator = (v: any) => v.stockLocator === true || [v.tipoLogistico, v.categoria, v.categoriaStock, v.categoriaComercial, v.cedidoTipo].some(value => norm(value).includes("stock locator"));
const isExpo = (v: any) => /^P(?:1[0-5]|[1-9])$/i.test(String(v.ubicacion || "").trim());
const isStockExpo = (v: any) => norm(v.tipoLogistico).includes("stock expo") || norm(v.tipoLogistico).includes("stock exposicion");

export default function GeniusDashboard() {
  const db = useFirestore();
  const router = useRouter();
  const vehiclesQuery = useMemo(() => query(collection(db, "vehiculos")), [db]);
  const { data: rawVehicles, loading } = useCollection(vehiclesQuery);
  const vehicles = (rawVehicles || []) as any[];

  const stats = useMemo(() => {
    const active = vehicles.filter(v => !isDelivered(v) && !isCeded(v) && !isStockLocator(v));
    return {
      total: vehicles.length,
      expo: active.filter(isExpo).length,
      entreplanta: active.filter(v => norm(v.ubicacion) === "entreplanta").length,
      terraza: active.filter(v => norm(v.ubicacion) === "terraza").length,
      entrega: active.filter(v => norm(v.ubicacion).includes("entrega")).length,
      demos: active.filter(isDemo).length,
      stockExpo: active.filter(isStockExpo).length,
      renting: active.filter(v => norm(v.tipoLogistico).includes("renting") || !!v.entidadRenting).length,
      cliente: active.filter(v => norm(v.tipoLogistico).includes("cliente") || (!!v.clienteLogistica && !v.entidadRenting)).length,
      delivered: vehicles.filter(isDelivered).length,
      stockLocator: vehicles.filter(isStockLocator).length,
      reserved: active.filter(v => norm(v.estado).includes("reserv")).length,
      prep: active.filter(v => norm(v.estado).includes("preparacion entrega")).length,
    };
  }, [vehicles]);

  const recent = useMemo(() => [...vehicles].sort((a,b) => {
    const da = Date.parse(a.updatedAt || a.createdAt || "") || 0;
    const db = Date.parse(b.updatedAt || b.createdAt || "") || 0;
    return db - da;
  }).slice(0,5), [vehicles]);

  const locationCards = [
    { label: "Exposición", value: stats.expo, note: "Plazas P1–P15", icon: LayoutGrid, href: "/showroom" },
    { label: "Entreplanta", value: stats.entreplanta, note: "Vehículos sobre piso", icon: Warehouse, href: "/stock?filter=entreplanta" },
    { label: "Terraza", value: stats.terraza, note: "Tercer piso", icon: MapPin, href: "/stock?filter=terraza" },
    { label: "Zona de entrega", value: stats.entrega, note: "Preparación / recogida", icon: Truck, href: "/delivery" },
  ];
  const useCards = [
    { label: "Stock exposición", value: stats.stockExpo, icon: Car, href: "/stock?filter=destino-stockexpo" },
    { label: "Demos", value: stats.demos, icon: KeyRound, href: "/stock?filter=destino-demo" },
    { label: "Renting", value: stats.renting, icon: Package, href: "/stock?filter=destino-renting" },
    { label: "Clientes", value: stats.cliente, icon: CalendarCheck, href: "/stock?filter=destino-clientes" },
    { label: "Stock Locator", value: stats.stockLocator, icon: MapPin, href: "/stock?filter=stocklocator" },
  ];

  const primaryStats = [
    { label: "Vehículos registrados", value: stats.total, href: "/stock?filter=todos" },
    { label: "En exposición", value: stats.expo, href: "/stock?filter=exposicion" },
    { label: "Demos activas", value: stats.demos, href: "/stock?filter=destino-demo" },
    { label: "Entregados", value: stats.delivered, href: "/stock?filter=entregados" },
  ];

  return (
    <div className="h-full overflow-y-auto bg-[#f5f7fa]">
      <div className="mx-auto max-w-[1600px] space-y-7 px-5 py-6 md:px-8 md:py-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0872bd]">Momentum Navarra · Genius Showroom</p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 md:text-[30px]">Centro de operaciones</h1>
            <p className="mt-1 text-sm text-slate-500">Resumen operativo de la flota y sus movimientos.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-9 border-slate-200 bg-white text-slate-700" onClick={() => router.refresh()}><RefreshCw className="mr-2 h-4 w-4"/> Actualizar</Button>
            <Button className="h-9 bg-[#0872bd] text-white hover:bg-[#005f9f]" onClick={() => router.push("/showroom?add=true")}><Plus className="mr-2 h-4 w-4"/> Añadir vehículo</Button>
          </div>
        </header>

        <section aria-label="Indicadores principales" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {primaryStats.map((item,index)=><Link key={item.label} href={item.href} className="group">
            <Card className="rounded-xl border-slate-200 bg-white shadow-none transition-colors hover:border-blue-300">
              <CardContent className="flex items-center justify-between p-4 md:px-5">
                <div><p className="text-xs font-medium text-slate-500">{item.label}</p><p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{loading?"—":item.value}</p></div>
                <ArrowUpRight className="h-4 w-4 text-slate-300 transition-colors group-hover:text-[#0872bd]"/>
              </CardContent>
            </Card>
          </Link>)}
        </section>

        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#0872bd]">Ubicación física</p><h2 className="text-lg font-semibold text-slate-900">Dónde están los vehículos</h2></div><Link href="/stock" className="shrink-0 text-xs font-medium text-[#0066b3] hover:underline">Ver todo el stock <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></Link></div>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {locationCards.map(item=><Link href={item.href} key={item.label} className="group">
              <Card className="rounded-xl border-slate-200 bg-white shadow-none transition-colors group-hover:border-blue-300">
                <CardContent className="flex items-center gap-3 p-4">
                  <span className="rounded-lg bg-slate-50 p-2 text-slate-500 group-hover:bg-blue-50 group-hover:text-[#0872bd]"><item.icon className="h-4 w-4"/></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-700">{item.label}</span><span className="mt-0.5 block text-[11px] text-slate-400">{item.note}</span></span>
                  <strong className="text-2xl font-semibold tabular-nums text-slate-900">{loading?"—":item.value}</strong>
                </CardContent>
              </Card>
            </Link>)}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-end justify-between"><div><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Clasificación secundaria</p><h2 className="text-base font-semibold text-slate-800">Destino y uso</h2></div><Link href="/stock" className="text-xs text-slate-500 hover:text-[#0066b3]">Gestionar <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></Link></div>
          <div className="grid grid-cols-2 gap-x-5 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-2 sm:grid-cols-3 xl:grid-cols-5">
            {useCards.map(item=><Link key={item.label} href={item.href} className="flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-slate-50">
              <item.icon className="h-4 w-4 shrink-0 text-slate-400"/>
              <span className="min-w-0 flex-1 truncate text-xs text-slate-600">{item.label}</span>
              <strong className="text-sm font-semibold tabular-nums text-slate-800">{loading?"—":item.value}</strong>
            </Link>)}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
          <Card className="overflow-hidden rounded-xl border-slate-200 bg-white shadow-none">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400">Actividad reciente</p><h2 className="mt-0.5 text-base font-semibold text-slate-900">Últimos vehículos modificados</h2></div><Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-500">En directo</Badge></div>
            <div className="divide-y divide-slate-100">
              {loading ? <p className="p-8 text-center text-sm text-slate-400">Cargando vehículos…</p> : recent.map(car=>{const color=getVehicleColor(car);return <button key={car.id} onClick={()=>router.push(`/showroom?s=${car.vin7||car.vin}`)} className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-slate-50">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-500"><Car className="h-4 w-4"/></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-800">{car.modelo||"Modelo sin definir"}</span><span className="mt-0.5 block truncate text-[11px] text-slate-400">{car.vin7||car.vin||"Sin bastidor"} · {car.ubicacion||"Sin ubicación"}</span></span>
                <span className="hidden items-center gap-2 text-[11px] text-slate-500 sm:flex"><span className="h-2 w-2 rounded-full border border-slate-200" style={{backgroundColor:color?.hex||"#e5e7eb"}}/>{car.motor||suggestedMotor(car.modelo||"")||"Motor pendiente"}</span><ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300"/>
              </button>})}
            </div>
            <div className="border-t border-slate-100 px-5 py-3 text-right"><Link href="/stock" className="text-xs font-medium text-[#0066b3] hover:underline">Abrir gestión de stock <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></Link></div>
          </Card>

          <div className="space-y-4">
            <Card className="rounded-xl border-slate-200 bg-white shadow-none"><CardContent className="p-5">
              <div><p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400">Atención necesaria</p><h2 className="mt-0.5 text-base font-semibold text-slate-900">Seguimiento de entregas</h2></div>
              <div className="mt-4 flex items-center justify-between border-b border-slate-100 pb-3"><span className="flex items-center gap-2 text-sm text-slate-600"><CalendarCheck className="h-4 w-4 text-amber-500"/> Reservados</span><strong className="text-lg tabular-nums text-slate-900">{loading?"—":stats.reserved}</strong></div>
              <div className="flex items-center justify-between pt-3"><span className="flex items-center gap-2 text-sm text-slate-600"><Clock3 className="h-4 w-4 text-blue-500"/> En preparación</span><strong className="text-lg tabular-nums text-slate-900">{loading?"—":stats.prep}</strong></div>
              <Button asChild variant="outline" className="mt-4 h-9 w-full"><Link href="/delivery">Ir a entregas <ArrowUpRight className="ml-2 h-4 w-4"/></Link></Button>
            </CardContent></Card>
            <Card className="rounded-xl border-blue-100 bg-[#f0f6fc] shadow-none"><CardContent className="flex items-center gap-3 p-4">
              <span className="rounded-lg bg-white p-2 text-[#0872bd]"><LayoutGrid className="h-5 w-5"/></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-800">Plano de exposición</span><span className="block text-xs text-slate-500">Consultar las 15 plazas del showroom</span></span>
              <Button asChild size="sm" className="bg-[#0872bd] text-white hover:bg-[#005f9f]"><Link href="/showroom">Abrir</Link></Button>
            </CardContent></Card>
          </div>
        </div>
      </div>
    </div>
  );
}
