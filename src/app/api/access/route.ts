import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
const ADMIN_EMAIL = "a.henares@momentummotor.es";
const TENANT_ID = "momentum-navarra";
const ROLES = ["manager", "operator", "viewer"] as const;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function sendEmail(to: string, subject: string, html: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) throw new Error("Faltan RESEND_API_KEY o RESEND_FROM_EMAIL en Vercel.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Resend no pudo enviar el correo: ${detail.slice(0, 300)}`);
  }
}

async function requireAdmin(request: NextRequest) {
  const bearer = request.headers.get("authorization") || "";
  const token = bearer.startsWith("Bearer ") ? bearer.slice(7) : "";
  if (!token) throw new Error("UNAUTHORIZED");
  const decoded = await getAdminAuth().verifyIdToken(token, true);
  if (decoded.email?.toLowerCase() !== ADMIN_EMAIL) throw new Error("FORBIDDEN");
  return decoded;
}

function errorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Error interno";
  if (message === "UNAUTHORIZED") return NextResponse.json({ error: "Debes iniciar sesión." }, { status: 401 });
  if (message === "FORBIDDEN") return NextResponse.json({ error: "No tienes permisos para esta operación." }, { status: 403 });

  const safeErrors = [
    "Correo electrónico no válido.", "Rol no válido.", "La cuenta administradora ya tiene acceso.",
    "Ya existe una cuenta de Firebase con ese correo. Revisa su perfil antes de invitarla de nuevo.",
    "Introduce un correo válido.", "Indica tu nombre completo.", "Indica tu departamento o concesionario.",
    "Explica brevemente por qué necesitas acceso.", "Ya existe una solicitud pendiente para este correo.",
    "La invitación no es válida.", "La invitación ha caducado, ya se ha utilizado o no corresponde a este correo.",
    "La cuenta no coincide con la invitación.", "La invitación ha caducado o ya se ha utilizado.",
    "La solicitud ya no está pendiente.", "Acción no reconocida."
  ];
  if (safeErrors.includes(message)) return NextResponse.json({ error: message }, { status: 400 });

  console.error("Error interno en /api/access:", error);
  return NextResponse.json({ error: "No se ha podido completar la operación. Inténtalo de nuevo." }, { status: 500 });
}

async function createInvitation(email: string, role: string, createdBy: string) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error("Correo electrónico no válido.");
  if (!ROLES.includes(role as typeof ROLES[number])) throw new Error("Rol no válido.");
  if (normalizedEmail === ADMIN_EMAIL) throw new Error("La cuenta administradora ya tiene acceso.");
  const existing = await getAdminAuth().getUserByEmail(normalizedEmail).catch(error => {
    if (error?.code === "auth/user-not-found") return null;
    throw error;
  });
  if (existing) throw new Error("Ya existe una cuenta de Firebase con ese correo. Revisa su perfil antes de invitarla de nuevo.");

  const token = randomBytes(32).toString("base64url");
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + 72 * 60 * 60 * 1000));
  const invitation = {
    email: normalizedEmail,
    tenantId: TENANT_ID,
    role,
    status: "pending",
    tokenHash: hashToken(token),
    expiresAt,
    createdAt: FieldValue.serverTimestamp(),
    createdBy,
  };
  await getAdminDb().collection("invitations").doc(normalizedEmail).set(invitation);
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://genius-bmw-momentum.vercel.app";
  const link = `${baseUrl.replace(/\/$/, "")}/register?email=${encodeURIComponent(normalizedEmail)}&token=${encodeURIComponent(token)}`;
  try {
    await sendEmail(
      normalizedEmail,
      "Invitación a Genius BMW Momentum",
      `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033"><h2 style="color:#003399">Genius BMW Momentum</h2><p>Has recibido una invitación para acceder a la plataforma de Momentum Navarra.</p><p>El enlace es personal y caduca en 72 horas. Si no has solicitado este acceso, ignora este correo.</p><p style="margin:28px 0"><a href="${link}" style="background:#0066b3;color:white;padding:13px 22px;border-radius:8px;text-decoration:none">Activar mi cuenta</a></p><p style="font-size:12px;color:#64748b">No compartas este enlace. Solo puede utilizarse una vez.</p></div>`
    );
  } catch (error) {
    await getAdminDb().collection("invitations").doc(normalizedEmail).update({
      status: "delivery_failed",
      tokenHash: FieldValue.delete(),
      deliveryFailedAt: FieldValue.serverTimestamp(),
    });
    throw error;
  }
  return { email: normalizedEmail, role, expiresAt: expiresAt.toDate().toISOString() };
}

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const [requestsSnap, invitationsSnap, usersSnap] = await Promise.all([
      getAdminDb().collection("accessRequests").orderBy("createdAt", "desc").limit(100).get(),
      getAdminDb().collection("invitations").orderBy("createdAt", "desc").limit(100).get(),
      getAdminDb().collection("users").limit(200).get(),
    ]);
    const serialize = (snap: any) => snap.docs.map(doc => {
      const data = doc.data();
      const { tokenHash, ...safeData } = data;
      return { id: doc.id, ...safeData, createdAt: data.createdAt?.toDate?.().toISOString() || null, expiresAt: data.expiresAt?.toDate?.().toISOString() || null };
    });
    return NextResponse.json({ requests: serialize(requestsSnap), invitations: serialize(invitationsSnap), users: serialize(usersSnap) });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = String(body?.action || "");

    if (action === "password-reset") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Introduce un correo válido.");
      const throttleRef = getAdminDb().collection("emailRateLimits").doc(hashToken(email));
      const maySend = await getAdminDb().runTransaction(async tx => {
        const throttle = await tx.get(throttleRef);
        const lastSentAt = throttle.data()?.lastPasswordResetAt as Timestamp | undefined;
        if (lastSentAt && Date.now() - lastSentAt.toMillis() < 60_000) return false;
        tx.set(throttleRef, { lastPasswordResetAt: Timestamp.now() }, { merge: true });
        return true;
      });
      if (!maySend) return NextResponse.json({ ok: true });
      const user = await getAdminAuth().getUserByEmail(email).catch(error => {
        if (error?.code === "auth/user-not-found") return null;
        throw error;
      });
      // Always return the same success response for unknown addresses to avoid account enumeration.
      if (!user || user.disabled) return NextResponse.json({ ok: true });
      const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://genius-bmw-momentum.vercel.app";
      const resetLink = await getAdminAuth().generatePasswordResetLink(email, { url: `${baseUrl.replace(/\/$/, "")}/login` });
      await sendEmail(
        email,
        "Restablecer contraseña · Genius BMW Momentum",
        `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033"><h2 style="color:#003399">Genius BMW Momentum</h2><p>Hemos recibido una solicitud para restablecer la contraseña de tu cuenta.</p><p style="margin:28px 0"><a href="${resetLink}" style="background:#0066b3;color:white;padding:13px 22px;border-radius:8px;text-decoration:none">Crear nueva contraseña</a></p><p>Si no has solicitado este cambio, ignora este correo. El enlace solo puede utilizarse una vez y caduca según la configuración de Firebase Authentication.</p></div>`
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "request") {
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const department = String(body.department || "").trim();
      const reason = String(body.reason || "").trim();
      if (name.length < 2 || name.length > 100) throw new Error("Indica tu nombre completo.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Introduce un correo válido.");
      if (!department || department.length > 100) throw new Error("Indica tu departamento o concesionario.");
      if (!reason || reason.length > 500) throw new Error("Explica brevemente por qué necesitas acceso.");
      const ref = getAdminDb().collection("accessRequests").doc(email);
      const rateRef = getAdminDb().collection("emailRateLimits").doc(hashToken(email));
      const allowed = await getAdminDb().runTransaction(async tx => {
        const [old, rate] = await Promise.all([tx.get(ref), tx.get(rateRef)]);
        if (old.exists && old.data()?.status === "pending") throw new Error("Ya existe una solicitud pendiente para este correo.");
        const lastRequest = rate.data()?.lastAccessRequestAt as Timestamp | undefined;
        if (lastRequest && Date.now() - lastRequest.toMillis() < 5 * 60_000) return false;
        tx.set(rateRef, { lastAccessRequestAt: Timestamp.now() }, { merge: true });
        return true;
      });
      if (!allowed) return NextResponse.json({ ok: true, emailSent: false });
      await ref.set({ name, email, department, reason, status: "pending", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      let emailSent = true;
      try {
        await sendEmail(
          ADMIN_EMAIL,
          "Nueva solicitud de acceso · Genius BMW Momentum",
          `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033"><h2 style="color:#003399">Nueva solicitud de acceso</h2><p><b>Nombre:</b> ${escapeHtml(name)}</p><p><b>Correo:</b> ${escapeHtml(email)}</p><p><b>Departamento:</b> ${escapeHtml(department)}</p><p><b>Motivo:</b> ${escapeHtml(reason)}</p><p>Entra en Configuración → Usuarios y contraseñas para aprobar o rechazar la solicitud.</p></div>`
        );
      } catch (mailError) {
        emailSent = false;
        console.error("Solicitud guardada, pero falló la notificación Resend:", mailError);
      }
      return NextResponse.json({ ok: true, emailSent });
    }

    if (action === "verify") {
      const email = String(body.email || "").trim().toLowerCase();
      const token = String(body.token || "");
      if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || token.length < 20 || token.length > 200) throw new Error("La invitación no es válida.");
      const snap = await getAdminDb().collection("invitations").doc(email).get();
      const data = snap.data();
      if (!data || data.status !== "pending" || data.tokenHash !== hashToken(token) || !data.expiresAt || data.expiresAt.toMillis() <= Date.now()) {
        throw new Error("La invitación ha caducado, ya se ha utilizado o no corresponde a este correo.");
      }
      return NextResponse.json({ ok: true, email, role: data.role });
    }

    if (action === "accept") {
      const bearer = request.headers.get("authorization") || "";
      const idToken = bearer.startsWith("Bearer ") ? bearer.slice(7) : "";
      if (!idToken) throw new Error("UNAUTHORIZED");
      const decoded = await getAdminAuth().verifyIdToken(idToken);
      const email = String(body.email || "").trim().toLowerCase();
      const token = String(body.token || "");
      const name = String(body.name || "").trim();
      if (!decoded.email || decoded.email.toLowerCase() !== email || name.length < 2 || name.length > 100 || token.length < 20 || token.length > 200) throw new Error("La cuenta no coincide con la invitación.");
      const ref = getAdminDb().collection("invitations").doc(email);
      await getAdminDb().runTransaction(async tx => {
        const snap = await tx.get(ref);
        const data = snap.data();
        if (!data || data.status !== "pending" || data.tokenHash !== hashToken(token) || !data.expiresAt || data.expiresAt.toMillis() <= Date.now()) {
          throw new Error("La invitación ha caducado o ya se ha utilizado.");
        }
        tx.create(getAdminDb().collection("users").doc(decoded.uid), {
          email, displayName: name, role: data.role, tenantId: data.tenantId,
          active: true, createdAt: FieldValue.serverTimestamp(), lastSeenAt: FieldValue.serverTimestamp(),
        });
        tx.update(ref, { status: "accepted", acceptedAt: FieldValue.serverTimestamp(), acceptedBy: decoded.uid, tokenHash: FieldValue.delete() });
      });
      return NextResponse.json({ ok: true });
    }

    const admin = await requireAdmin(request);
    if (action === "invite") {
      const result = await createInvitation(String(body.email || ""), String(body.role || "operator"), admin.uid);
      return NextResponse.json({ ok: true, invitation: result });
    }
    if (action === "approve") {
      const email = String(body.email || "").trim().toLowerCase();
      const ref = getAdminDb().collection("accessRequests").doc(email);
      const snap = await ref.get();
      if (!snap.exists || snap.data()?.status !== "pending") throw new Error("La solicitud ya no está pendiente.");
      const invitation = await createInvitation(email, String(body.role || "operator"), admin.uid);
      await ref.update({ status: "approved", reviewedAt: FieldValue.serverTimestamp(), reviewedBy: ADMIN_EMAIL });
      return NextResponse.json({ ok: true, invitation });
    }
    if (action === "reject") {
      const email = String(body.email || "").trim().toLowerCase();
      const ref = getAdminDb().collection("accessRequests").doc(email);
      const snap = await ref.get();
      if (!snap.exists || snap.data()?.status !== "pending") throw new Error("La solicitud ya no está pendiente.");
      await ref.update({ status: "rejected", reviewedAt: FieldValue.serverTimestamp(), reviewedBy: ADMIN_EMAIL });
      return NextResponse.json({ ok: true });
    }
    throw new Error("Acción no reconocida.");
  } catch (error) { return errorResponse(error); }
}

function escapeHtml(value: string) {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, char => entities[char] || char);
}
