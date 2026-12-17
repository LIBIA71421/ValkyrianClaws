# VALKYRIAN CLAWS

Sitio web multipágina en React para el estudio de uñas: inicio, servicios y sets, galería, agenda, fidelidad, gift cards y panel privado de administración. La portada presenta fotografías de diseños del estudio; la agenda tiene tarjetas de set seleccionables y un mini calendario.

## Desarrollo local

Requiere Node.js 22+.

```bash
npm install
npm run dev
npm test
npm run build
```

`npm run dev` inicia Vite y la API Express. La API usa una base SQLite persistente en `data/valkyrian.sqlite` y guarda imágenes administradas en `data/uploads/`; ambos están excluidos de Git.

En desarrollo, el código de inicio de sesión aparece en el propio formulario. Para producción, configura `.env` con una clave aleatoria de sesión y credenciales SMTP para enviar los códigos por correo. El servidor rechaza arrancar en producción si SMTP o `SESSION_SECRET` no están configurados:

```env
NODE_ENV=production
PORT=3000
ADMIN_EMAIL=baka65311131@gmail.com
SESSION_SECRET=<secreto aleatorio de al menos 32 caracteres>
DATABASE_PATH=data/valkyrian.sqlite
SMTP_HOST=<host del proveedor de correo>
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<usuario SMTP>
SMTP_PASSWORD=<secreto SMTP>
SMTP_FROM=<dirección verificada>
```

Las cuentas nuevas se verifican por código de un solo uso enviado por email. El rol de administradora se asigna en el servidor únicamente al correo configurado en `ADMIN_EMAIL`. La sesión es una cookie HttpOnly; el frontend no almacena credenciales ni decide los permisos.

## Despliegue en Railway

El `Dockerfile` compila el frontend y ejecuta la API en producción. Crea un proyecto en Railway desde el repositorio de GitHub, añade un volumen montado en `/app/data` para conservar la base SQLite y las imágenes subidas, y configura estas variables antes del primer deploy:

- `ADMIN_EMAIL=baka65311131@gmail.com`
- `SESSION_SECRET` con al menos 32 caracteres aleatorios.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM` de un proveedor de correo.

Railway inyecta `PORT`; el contenedor configura `NODE_ENV=production` y `DATABASE_PATH=/app/data/valkyrian.sqlite`. Después del deploy, genera un dominio público HTTPS desde la configuración del servicio.

## Backend implementado

- Inicio/cierre de sesión por código de email, expiración y límite de intentos; límites por IP para solicitar/verificar códigos.
- Reservas persistentes con dirección, adelanto de Bs 30, sets, promoción y canje de ValkyrianCoins. SQLite impide reservar más de un turno activo en una fecha, incluso con solicitudes simultáneas. El horario es de lunes a viernes a las 7:00 a. m.; el cliente confirma que su dirección corresponde a Cercado.
- Los precios, descuentos (15% para Intermedio/Exclusivo en reservas de regalo) y saldo canjeable se recalculan en el servidor. Un canje deja al menos Bs 30 para el adelanto; si se cancela la cita, los coins se devuelven.
- El panel de administradora muestra las solicitudes. Confirmar una cita completada acredita automáticamente 10 ValkyrianCoins y genera un QR firmado; la acción está protegida por rol de servidor.
- Las gift cards de Bs 100/200/300 quedan en estado pendiente de pago hasta que la administradora confirme el pago. Su vigencia es de tres meses.
- La galería pública obtiene fotos guardadas en el servidor; solo la administradora puede subir JPG, PNG o WebP (máximo 5 MB por imagen, hasta ocho imágenes por envío).

La compra de gift cards y el adelanto aún se coordinan por WhatsApp: no hay pasarela de pago conectada. El QR se firma en el backend, pero todavía no existe una pantalla pública para validar escaneos.

## WhatsApp e Instagram

Los enlaces públicos apuntan al WhatsApp **+591 57771146** y a **@valkyrian_claws**. Abren el chat/perfil, pero no sincronizan mensajes con el asistente.

Para automatizar mensajes:

1. Convierte el número a WhatsApp Business y configura WhatsApp Cloud API desde Meta Business. Configura webhooks HTTPS para mensajes entrantes y respuestas con la API oficial.
2. Cambia Instagram a cuenta profesional y vincúlala a una página de Facebook bajo Meta Business.
3. Registra una app de Meta, solicita los permisos de Instagram Messaging y configura sus webhooks/revisión requeridos.
4. Añade al backend un receptor de webhooks que invoque el asistente y responda usando las APIs autorizadas. Guarda los tokens únicamente como secretos del servidor.

Nunca publiques contraseñas, códigos de verificación, tokens o claves en el frontend ni en el repositorio.
