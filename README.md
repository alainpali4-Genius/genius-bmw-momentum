# 🚀 Genius BMW - Momentum Navarra

Sistema de gestión logística VN y exposición premium para Momentum Navarra.

## 🛠️ COMANDO DE ACTUALIZACIÓN RÁPIDA (PARA GITHUB Y VERCEL)
Copia y pega este comando en tu terminal para guardar tus cambios, sincronizar con la nube y desplegar en Vercel sin errores de conflictos:

```bash
git add . && git commit -m "Update: Sincronización Genius BMW" && git pull origin main --rebase && git push origin main
```

---

## 🎨 Branding & Identidad Corporativa
- **Favicon**: Logotipo oficial de BMW implementado mediante `src/app/icon.tsx` (estándar Next.js) para máxima nitidez en URL.
- **Logo Sidebar**: Se utiliza `/logo-product-genius.png` en la barra lateral y cabecera móvil.
- **Interfaz**: Colores oficiales BMW M (Azul Portimao y Rojo M) aplicados en todo el sistema.

## 📦 Funcionalidades Core
- **Plano de Exposición**: Gestión visual con intercambio inteligente de plazas y salida automática a stock.
- **Inventario IA**: Escáner de bastidor optimizado con compresión automática (<1MB) y detección VIN7.
- **Control de Stock**: Filtros rápidos para Terraza, Entreplanta, Lavadero y Zona de Entrega.
- **Entregas**: Planificación logística y control de actas de entrega.

## 🚀 Notas de Despliegue
Si el favicon no cambia tras un despliegue, recuerda abrir la web en una **ventana de incógnito** o pulsar `Ctrl + F5` para refrescar la caché del navegador.

## 🔐 Acceso, invitaciones y recuperación

El acceso nuevo se gestiona desde Firebase Authentication y un flujo de invitación aprobado por el administrador:

- Recuperación de contraseña mediante el correo de restablecimiento de Firebase.
- Solicitudes de acceso notificadas a `a.henares@momentummotor.es`.
- Aprobación y envío de invitaciones desde Configuración → Usuarios y contraseñas.
- Enlaces de invitación personales, de un solo uso y con caducidad de 72 horas.
- Las altas de perfiles se ejecutan en servidor mediante Firebase Admin.

### Variables necesarias en Vercel

Configurar como variables de entorno **server-only** (Production y Preview según corresponda):

- `FIREBASE_SERVICE_ACCOUNT_JSON`: JSON completo de una cuenta de servicio del mismo proyecto Firebase usado por la aplicación web.
- `RESEND_API_KEY`: clave API privada de Resend.
- `RESEND_FROM_EMAIL`: remitente de un dominio verificado en Resend, por ejemplo `Genius BMW Momentum <accesos@dominio-verificado.es>`.
- `NEXT_PUBLIC_APP_URL`: URL pública de la aplicación para construir enlaces de invitación.

No introducir claves privadas en el repositorio ni en variables `NEXT_PUBLIC_*`. En Firebase Authentication, comprobar que el proveedor Correo/contraseña está habilitado y que los dominios de producción y preview necesarios están autorizados. Publicar también las reglas actualizadas de `firestore.rules`.
