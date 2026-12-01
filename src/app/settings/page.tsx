'use client';

import { useEffect, useMemo, useState } from "react";
import {
  Settings, ShieldCheck, Database, Palette, MapPin, ClipboardList,
  Download, Car, Users, SlidersHorizontal, FileJson, AlertTriangle,
  RefreshCw, CheckCircle2, LockKeyhole, HardDrive, ArrowDownToLine, Mail, KeyRound
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useFirestore, useCollection, useAuth } from "@/firebase";
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth";
import { collection } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";

type Section = "general" | "stock" | "backup" | "users" | "security";

const menu: { id: Section; label: string; description: string; icon: any }[] = [
  { id: "general", label: "General", description: "Parámetros y estado de la aplicación", icon: SlidersHorizontal },
  { id: "stock", label: "Gestión de stock", description: "Inventario y datos operativos", icon: Car },
  { id: "backup", label: "Exportación y copias", description: "Descargar una copia de los datos", icon: HardDrive },
  { id: "users", label: "Usuarios y contraseñas", description: "Cuentas y permisos de acceso", icon: Users },
  { id: "security", label: "Seguridad", description: "Autenticación y protección de datos", icon: LockKeyhole },
];

const collectionsToExport = ["vehiculos", "movimientos", "entregas", "incidencias"] as const;

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function SettingsPage() {
  const db = useFirestore();
  const auth = useAuth();
  const currentUser = auth.currentUser;
  const isAdmin = currentUser?.email?.trim().toLowerCase() === "a.henares@momentummotor.es";
  const { toast } = useToast();
  const [active, setActive] = useState<Section>("general");
  const [exporting, setExporting] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"manager" | "operator" | "viewer">("operator");
  const [inviting, setInviting] = useState(false);
  const [inviteMessage, setInviteMessage] = useState("");
  const [invitationLink, setInvitationLink] = useState("");
  const [accessRequests, setAccessRequests] = useState<any[]>([]);
  const [accessInvitations, setAccessInvitations] = useState<any[]>([]);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [reviewBusy, setReviewBusy] = useState("");
  const usersQuery = useMemo(() => isAdmin ? collection(db, "users") : null, [db, isAdmin]);
  const { data: userProfiles } = useCollection(usersQuery);

  const vehiclesQuery = useMemo(() => collection(db, "vehiculos"), [db]);
  const movementsQuery = useMemo(() => collection(db, "movimientos"), [db]);
  const deliveriesQuery = useMemo(() => collection(db, "entregas"), [db]);
  const incidentsQuery = useMemo(() => collection(db, "incidencias"), [db]);
  const { data: vehiclesData, loading: vehiclesLoading } = useCollection(vehiclesQuery);
  const { data: movementsData, loading: movementsLoading } = useCollection(movementsQuery);
  const { data: deliveriesData, loading: deliveriesLoading } = useCollection(deliveriesQuery);
  const { data: incidentsData, loading: incidentsLoading } = useCollection(incidentsQuery);
  // useCollection devuelve null mientras llega la primera respuesta de Firestore.
  // Normalizamos a arrays para evitar excepciones al calcular contadores o exportar.
  const vehicles = vehiclesData ?? [];
  const movements = movementsData ?? [];
  const deliveries = deliveriesData ?? [];
  const incidents = incidentsData ?? [];

  const loading = vehiclesLoading || movementsLoading || deliveriesLoading || incidentsLoading;
  const counts = [
    { label: "Vehículos", value: vehicles.length },
    { label: "Movimientos", value: movements.length },
    { label: "Entregas", value: deliveries.length },
    { label: "Incidencias", value: incidents.length },
  ];

  const refreshAccessData = async () => {
    if (!currentUser || !isAdmin) return;
    setLoadingAccess(true);
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/access", { headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudieron cargar las solicitudes.");
      setAccessRequests(result.requests || []);
      setAccessInvitations(result.invitations || []);
    } catch (error) {
      console.error("Error cargando solicitudes de acceso:", error);
      setInviteMessage("No se pudieron cargar las solicitudes. Comprueba la configuración del servidor.");
    } finally { setLoadingAccess(false); }
  };

  useEffect(() => {
    if (active === "users" && isAdmin) void refreshAccessData();
  }, [active, currentUser]);

  const submitInvite = async () => {
    setInviteMessage("");
    setInvitationLink("");
    const email = inviteEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setInviteMessage("Introduce un correo válido."); return; }
    if (email === currentUser?.email?.toLowerCase()) { setInviteMessage("Esta cuenta ya es administradora."); return; }
    if (!currentUser) { setInviteMessage("No hay una sesión de administrador válida."); return; }
    setInviting(true);
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/access", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "invite", email, role: inviteRole, createdBy: currentUser.uid }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo enviar la invitación.");
      setInviteMessage(`Invitación creada para ${email}. Copia y comparte este enlace; caduca en 72 horas y solo se puede utilizar una vez.`);
      setInvitationLink(result.invitation?.link || "");
      setInviteEmail("");
      await refreshAccessData();
    } catch (error: any) { setInviteMessage(error?.message || "No se pudo enviar la invitación."); }
    finally { setInviting(false); }
  };

  const reviewRequest = async (email: string, action: "approve" | "reject") => {
    if (!currentUser) return;
    setReviewBusy(email);
    setInviteMessage("");
    setInvitationLink("");
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/access", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, email, role: "operator" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo tramitar la solicitud.");
      setInviteMessage(action === "approve" ? `Solicitud aprobada. Copia y comparte este enlace con ${email}; caduca en 72 horas.` : `Solicitud de ${email} rechazada.`);
      setInvitationLink(result.invitation?.link || "");
      await refreshAccessData();
    } catch (error: any) { setInviteMessage(error?.message || "No se pudo tramitar la solicitud."); }
    finally { setReviewBusy(""); }
  };

  const exportAll = () => {
    if (loading) return;
    setExporting(true);
    try {
      const backup = {
        application: "GENIUS BMW EXPO · Momentum Navarra",
        exportedAt: new Date().toISOString(),
        formatVersion: 1,
        collections: {
          vehiculos,
          movimientos: movements,
          entregas: deliveries,
          incidencias: incidents,
        },
      };
      const date = new Date().toISOString().slice(0, 10);
      downloadJson(`genius-momentum-backup-${date}.json`, backup);
      toast({ title: "Copia descargada", description: "Se han incluido vehículos, movimientos, entregas e incidencias." });
    } catch {
      toast({ variant: "destructive", title: "No se pudo exportar", description: "Vuelve a intentarlo." });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50">
      <div className="mx-auto max-w-[1450px] space-y-6 px-5 py-7 md:px-8 md:py-9">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0066b3]">Sistema · Momentum Navarra</p>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Configuración</h1>
          <p className="mt-1 text-sm text-slate-500">Centro de administración de GENIUS: inventario, copias de seguridad, usuarios y seguridad.</p>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
          <Card className="h-fit rounded-2xl border-slate-200 bg-white shadow-sm">
            <CardContent className="space-y-1 p-3">
              <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Administración</p>
              {menu.map(item => {
                const Icon = item.icon;
                return <button key={item.id} onClick={() => setActive(item.id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${active === item.id ? "bg-blue-50 text-[#005eb8]" : "text-slate-600 hover:bg-slate-50"}`}>
                  <Icon className="h-5 w-5 shrink-0"/>
                  <span className="min-w-0"><span className="block text-sm font-semibold">{item.label}</span><span className="mt-0.5 block text-[11px] text-slate-400">{item.description}</span></span>
                </button>;
              })}
            </CardContent>
          </Card>

          <div className="min-w-0 space-y-5">
            {active === "general" && <>
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                <CardContent className="flex items-start gap-4 p-5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0066b3]"><Settings className="h-5 w-5"/></div>
                  <div className="min-w-0"><h2 className="font-semibold text-slate-900">Panel de administración</h2><p className="mt-1 text-sm leading-6 text-slate-500">Desde este menú se centraliza la gestión de la aplicación. Las acciones disponibles se habilitan de forma progresiva para proteger los datos reales del concesionario.</p></div>
                  <Badge variant="outline" className="ml-auto shrink-0">GENIUS</Badge>
                </CardContent>
              </Card>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { icon: MapPin, title: "Zonas logísticas", detail: "Exposición P1–P15, stock, terraza y entreplanta." },
                  { icon: ClipboardList, title: "Estados de vehículo", detail: "Exposición, stock, demo, cliente, reservado, entregado y cedido." },
                  { icon: Palette, title: "Identidad visual", detail: "Interfaz y elementos visuales Momentum." },
                  { icon: Database, title: "Base de datos", detail: "Persistencia operativa en Firebase / Firestore." },
                ].map(item => <Card key={item.title} className="rounded-xl border-slate-200 bg-white shadow-sm"><CardContent className="flex items-start gap-3 p-4"><item.icon className="mt-0.5 h-5 w-5 text-slate-500"/><div><h3 className="text-sm font-semibold text-slate-800">{item.title}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{item.detail}</p></div><CheckCircle2 className="ml-auto h-4 w-4 text-emerald-600"/></CardContent></Card>)}
              </div>
            </>}

            {active === "stock" && <>
              <div><h2 className="text-xl font-semibold text-slate-900">Gestión de stock y datos</h2><p className="mt-1 text-sm text-slate-500">Resumen de los registros almacenados en las colecciones operativas.</p></div>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{counts.map(item => <Card key={item.label} className="rounded-xl border-slate-200 bg-white shadow-sm"><CardContent className="p-4"><p className="text-xs text-slate-500">{item.label}</p><p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{loading ? "…" : item.value}</p></CardContent></Card>)}</div>
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm"><CardContent className="space-y-3 p-5"><div className="flex items-center gap-3"><Car className="h-5 w-5 text-[#0066b3]"/><h3 className="font-semibold text-slate-900">Inventario operativo</h3></div><p className="text-sm leading-6 text-slate-500">La edición individual de vehículos se realiza desde Stock y la ficha de cada vehículo. La eliminación masiva se mantendrá bloqueada hasta disponer de inicio de sesión, permisos de administrador y copia de seguridad verificable.</p><Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">Acciones destructivas protegidas</Badge></CardContent></Card>
            </>}

            {active === "backup" && <>
              <div><h2 className="text-xl font-semibold text-slate-900">Exportación y copias de seguridad</h2><p className="mt-1 text-sm text-slate-500">Descarga una copia local de los datos operativos actuales.</p></div>
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm"><CardContent className="space-y-4 p-5">
                <div className="flex items-start gap-3"><div className="rounded-xl bg-blue-50 p-3 text-[#0066b3]"><FileJson className="h-6 w-6"/></div><div className="flex-1"><h3 className="font-semibold text-slate-900">Copia completa en JSON</h3><p className="mt-1 text-sm leading-6 text-slate-500">Incluye vehículos, historial de movimientos, entregas e incidencias. El archivo se descarga en tu ordenador y puede conservarse como respaldo.</p></div></div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{counts.map(item=><div key={item.label} className="rounded-lg bg-slate-50 p-3"><p className="text-[11px] text-slate-500">{item.label}</p><p className="text-lg font-semibold tabular-nums">{loading ? "…" : item.value}</p></div>)}</div>
                <Button onClick={exportAll} disabled={loading || exporting} className="h-11 w-full bg-[#0066b3] text-white hover:bg-[#00549a] sm:w-auto"><Download className="mr-2 h-4 w-4"/>{exporting ? "Preparando copia…" : "Exportar todos los datos"}</Button>
                <p className="text-[11px] text-slate-400">La exportación no modifica ni elimina ningún registro de Firestore.</p>
              </CardContent></Card>
            </>}

            {active === "users" && <>
              <div><h2 className="text-xl font-semibold text-slate-900">Mi cuenta y acceso</h2><p className="mt-1 text-sm text-slate-500">Datos de la sesión actual y cambio seguro de contraseña.</p></div>
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm"><CardContent className="space-y-4 p-5">
                <div className="flex items-center gap-3"><div className="rounded-xl bg-blue-50 p-3 text-[#0066b3]"><Mail className="h-5 w-5"/></div><div><p className="text-xs text-slate-500">Cuenta autorizada</p><p className="font-semibold text-slate-900">{currentUser?.email || "Sin sesión"}</p></div><Badge className="ml-auto" variant="outline">{isAdmin ? "Administrador" : "Usuario"}</Badge></div>
                <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Concesionario actual: <strong>Momentum Navarra</strong>. La cuenta está preparada para evolucionar a usuarios y concesionarios independientes.</div>
              </CardContent></Card>
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm"><CardContent className="space-y-4 p-5">
                <div className="flex items-center gap-3"><KeyRound className="h-5 w-5 text-[#0066b3]"/><h3 className="font-semibold text-slate-900">Cambiar contraseña</h3></div>
                <p className="text-sm text-slate-500">Por seguridad, confirma primero tu contraseña actual. Si la sesión ha caducado, vuelve a iniciar sesión e inténtalo de nuevo.</p>
                <div><label className="mb-1 block text-xs font-semibold text-slate-600">Contraseña actual</label><input type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-600"/></div>
                <div className="grid gap-3 sm:grid-cols-2"><div><label className="mb-1 block text-xs font-semibold text-slate-600">Nueva contraseña</label><input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-600"/></div><div><label className="mb-1 block text-xs font-semibold text-slate-600">Repetir nueva contraseña</label><input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-600"/></div></div>
                {passwordMessage && <p role="status" className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{passwordMessage}</p>}
                <Button disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword} onClick={async()=>{setPasswordMessage("");if(newPassword.length<8){setPasswordMessage("La nueva contraseña debe tener al menos 8 caracteres.");return;}if(newPassword!==confirmPassword){setPasswordMessage("Las nuevas contraseñas no coinciden.");return;}if(!currentUser?.email){setPasswordMessage("No hay una sesión válida.");return;}setSavingPassword(true);try{const credential=EmailAuthProvider.credential(currentUser.email,currentPassword);await reauthenticateWithCredential(currentUser,credential);await updatePassword(currentUser,newPassword);setCurrentPassword("");setNewPassword("");setConfirmPassword("");setPasswordMessage("Contraseña actualizada correctamente.");}catch(e:any){setPasswordMessage(e?.code==="auth/wrong-password"||e?.code==="auth/invalid-credential"?"La contraseña actual no es correcta.":e?.code==="auth/requires-recent-login"?"La sesión ha caducado. Cierra sesión y vuelve a entrar antes de cambiar la contraseña.":"No se ha podido actualizar la contraseña. Inténtalo de nuevo.");}finally{setSavingPassword(false);}}} className="bg-[#0066b3] text-white hover:bg-[#00549a]">{savingPassword?"Actualizando…":"Actualizar contraseña"}</Button>
              </CardContent></Card>
              {isAdmin && <Card className="rounded-2xl border-slate-200 bg-white shadow-sm"><CardContent className="space-y-4 p-5">
                <div><h3 className="font-semibold text-slate-900">Invitar a Momentum Navarra</h3><p className="mt-1 text-sm leading-6 text-slate-500">La invitación se vincula a un correo concreto. El usuario deberá activar su cuenta desde /register.</p></div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_170px]">
                  <div><label className="mb-1 block text-xs font-semibold text-slate-600">Correo electrónico</label><input type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="usuario@concesionario.es" className="w-full rounded-lg border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-600"/></div>
                  <div><label className="mb-1 block text-xs font-semibold text-slate-600">Rol</label><select value={inviteRole} onChange={e=>setInviteRole(e.target.value as any)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm"><option value="manager">Responsable</option><option value="operator">Operador</option><option value="viewer">Solo lectura</option></select></div>
                </div>
                <Button disabled={inviting || !inviteEmail.trim() || currentUser?.email?.toLowerCase() !== "a.henares@momentummotor.es"} onClick={submitInvite} className="bg-[#0066b3] text-white hover:bg-[#00549a]">{inviting?"Enviando invitación…":"Enviar invitación por correo"}</Button>
                {inviteMessage && <div role="status" className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700"><p>{inviteMessage}</p>{invitationLink && <div className="flex flex-col gap-2 sm:flex-row"><input readOnly value={invitationLink} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"/><Button type="button" size="sm" onClick={async()=>{try{await navigator.clipboard.writeText(invitationLink);setInviteMessage("Enlace copiado. Ya puedes compartirlo con el usuario.");}catch{setInviteMessage("No se ha podido copiar automáticamente. Selecciona y copia el enlace manualmente.");}}}>Copiar enlace</Button></div>}</div>}
                <div className="border-t border-slate-100 pt-4">
                  <div className="mb-3 flex items-center justify-between gap-3"><div><h4 className="text-sm font-semibold text-slate-800">Solicitudes de acceso</h4><p className="text-xs text-slate-500">Las solicitudes aprobadas reciben automáticamente una invitación personal.</p></div><Button variant="outline" size="sm" onClick={refreshAccessData} disabled={loadingAccess}>{loadingAccess?"Actualizando…":"Actualizar"}</Button></div>
                  {loadingAccess ? <p className="text-sm text-slate-500">Cargando solicitudes…</p> : accessRequests.filter(item=>item.status==="pending").length ? <div className="space-y-3">{accessRequests.filter(item=>item.status==="pending").map((item:any)=><div key={item.id} className="rounded-xl border border-slate-200 p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold text-slate-900">{item.name}</p><p className="text-xs text-slate-500">{item.email} · {item.department}</p></div><Badge variant="outline">Pendiente</Badge></div><p className="mt-2 text-sm text-slate-600">{item.reason}</p><div className="mt-3 flex gap-2"><Button size="sm" disabled={!!reviewBusy} onClick={()=>reviewRequest(item.email,"approve")} className="bg-[#0066b3] text-white hover:bg-[#00549a]">{reviewBusy===item.email?"Procesando…":"Aprobar y enviar invitación"}</Button><Button size="sm" variant="outline" disabled={!!reviewBusy} onClick={()=>reviewRequest(item.email,"reject")}>Rechazar</Button></div></div>)}</div> : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">No hay solicitudes pendientes.</p>}
                </div>
                <div className="border-t border-slate-100 pt-4"><h4 className="mb-2 text-sm font-semibold text-slate-800">Últimas invitaciones</h4>{accessInvitations.length ? <div className="space-y-2">{accessInvitations.slice(0,8).map((item:any)=><div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"><div><p className="text-sm font-medium text-slate-800">{item.email}</p><p className="text-xs text-slate-500">{item.expiresAt ? `Caduca: ${new Date(item.expiresAt).toLocaleString("es-ES")}` : "Invitación anterior"}</p></div><Badge variant="outline">{item.status}</Badge></div>)}</div>:<p className="text-xs text-slate-500">Todavía no hay invitaciones.</p>}</div>
<div className="border-t border-slate-100 pt-4"><h4 className="mb-2 text-sm font-semibold text-slate-800">Cuentas activas</h4>{(userProfiles||[]).length ? <div className="space-y-2">{(userProfiles||[]).map((profile:any)=><div key={profile.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"><div><p className="text-sm font-medium text-slate-800">{profile.displayName||profile.email}</p><p className="text-xs text-slate-500">{profile.email}</p></div><Badge variant="outline">{profile.role||"usuario"}</Badge></div>)}</div>:<p className="text-xs text-slate-500">Todavía no hay perfiles adicionales registrados.</p>}</div>
              </CardContent></Card>}
            </>}

            {active === "security" && <>
              <div><h2 className="text-xl font-semibold text-slate-900">Seguridad y permisos</h2><p className="mt-1 text-sm text-slate-500">Estado de la protección de datos y próximos controles.</p></div>
              <Card className="rounded-2xl border-red-200 bg-red-50/70 shadow-sm"><CardContent className="flex items-start gap-3 p-5"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700"/><div><h3 className="font-semibold text-red-950">Revisión de seguridad prioritaria</h3><p className="mt-1 text-sm leading-6 text-red-900/80">El flujo de solicitudes, invitaciones y altas se procesa en el servidor mediante Firebase Admin. Las solicitudes e invitaciones no son accesibles directamente desde el navegador y las cuentas nuevas requieren una invitación personal aprobada por el administrador.</p></div></CardContent></Card>
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm"><CardContent className="space-y-3 p-5"><h3 className="font-semibold text-slate-900">Plan de protección</h3>{["Recuperación de contraseña mediante Firebase Authentication","Solicitudes de acceso notificadas por correo","Invitaciones de un solo uso con caducidad de 72 horas","Validación de administrador en servidor","Reglas de Firestore para separar perfiles y solicitudes"].map((v,i)=><div key={v} className="flex items-center gap-3 text-sm text-slate-600"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold">{i+1}</span>{v}</div>)}</CardContent></Card>
            </>}
          </div>
        </div>
        <p className="flex items-center gap-2 text-[11px] text-slate-400"><RefreshCw className="h-3.5 w-3.5"/> Los datos se consultan directamente desde Firestore. Las exportaciones son copias de lectura.</p>
      </div>
    </div>
  );
}
