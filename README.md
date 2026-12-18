# VALKYRIAN CLAWS

Sitio web multipágina en React para el estudio de uñas: inicio, servicios y sets, galería, agenda, fidelidad, gift cards y panel privado de administración. La agenda ofrece turnos de lunes a viernes a las 7:00 a. m. y una prueba de sensibilidad opcional que reserva dos días consecutivos.

## Desarrollo local

Requiere Node.js 22+.

```bash
npm install
npm run dev
npm test
npm run build
```

`npm run dev` inicia Vite y la API Express con SQLite. La base local y las imágenes se guardan en `data/`, excluida de Git. El acceso local también requiere un cliente OAuth de Google: define `GOOGLE_CLIENT_ID` y `VITE_GOOGLE_CLIENT_ID` en `.env` (no lo subas a Git). Para probar Pages Functions y bindings de Cloudflare localmente, configura los bindings de Wrangler y ejecuta `npm run pages:dev`.

La API Express de desarrollo puede usar un asistente simulado; el asistente LLM se ejecuta en Workers AI en Cloudflare.

## Publicación y servicios

El frontend estático se publica en GitHub Pages; Cloudflare Pages (`https://valkyrian-claws.pages.dev`) ejecuta la API. GitHub Pages no ejecuta el backend. D1 guarda las reservas, cuentas y fotos; Workers AI atiende el asistente. No se necesita R2 ni una tarjeta para guardar imágenes. Las sesiones usan tokens Bearer para que la web de GitHub Pages pueda comunicarse con la API de Cloudflare.

### GitHub Pages

1. En GitHub, abre **Settings → Pages** y elige **GitHub Actions** como fuente.
2. Crea un cliente OAuth de tipo **Aplicación web** en [Google Cloud Console](https://console.cloud.google.com/apis/credentials). Configura la pantalla de consentimiento y agrega estos orígenes autorizados de JavaScript (sin rutas):
   - `https://libia71421.github.io`
   - `http://localhost:5173` para desarrollo local.
   Si Google solicita verificar el dominio autorizado, sigue su proceso de verificación de propiedad en Search Console para el sitio de GitHub Pages. `github.io` no permite configurar registros DNS propios; si Google no acepta la verificación del sitio, el inicio de sesión público requerirá un dominio verificable u otro proveedor de acceso.
3. Copia el **Client ID** (no es secreto) a **GitHub → Settings → Secrets and variables → Actions → Variables** como `GOOGLE_CLIENT_ID`.
4. El workflow de Actions publicará el frontend en `https://libia71421.github.io/valkyrianclaws/` en cada cambio a `main`.

### API de Cloudflare

1. La base D1 ya está creada y sus migraciones remotas aplicadas. Su ID está en `wrangler.jsonc`.
2. En el proyecto Pages `valkyrian-claws`, configura en **Settings → Functions** el binding D1 `DB` y el binding Workers AI `AI`.
3. En **Settings → Variables and Secrets** para Production, agrega `GOOGLE_CLIENT_ID` con el mismo Client ID de Google y `ADMIN_EMAIL=baka65311131@gmail.com`. Añade `SESSION_SECRET` como secreto, generado localmente con:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

4. Con Wrangler autenticado, ejecuta `npm run pages:deploy` para publicar la API. El proyecto Pages actual es de carga directa, así que los cambios del backend se publican con ese comando; el frontend se publica automáticamente desde GitHub Actions.

La API solo permite el origen del sitio GitHub Pages y `localhost:5173` para desarrollo. Google verifica la identidad; la aplicación nunca recibe la contraseña. No hace falta Resend, un remitente de correo ni un dominio propio. El Client ID es público, pero el `SESSION_SECRET` debe permanecer secreto. No compartas tokens ni secretos en el chat o en el repositorio.

Para desarrollo local, configura `GOOGLE_CLIENT_ID` en el servidor Express y `VITE_GOOGLE_CLIENT_ID` en el frontend. Para probar Pages Functions y bindings localmente se usan `npm run pages:dev` y `npm run d1:apply:local`. Workers AI no tiene simulación local: las inferencias locales se conectan remotamente a Cloudflare y pueden consumir cuota. Cada foto tiene un máximo de 1.5 MB por el límite de fila de D1.

No compartas contraseñas, códigos, tokens ni secretos en el chat o en el repositorio.

## Políticas de agenda y fidelidad

- Solo se ofrecen servicios de acrílico: esculpido o baño de acrílico, de lunes a viernes a las 7:00 a. m., con un turno por día.
- La prueba de sensibilidad cuesta Bs 25 y reserva dos turnos consecutivos entre lunes y jueves. Se cobra una vez; el segundo día corresponde al servicio. No diagnostica alergias.
- El adelanto es Bs 30. Si una cita confirmada se cancela, se conserva como crédito para reprogramar, sin devolución. El crédito puede aplicarse al adelanto de una nueva reserva.
- Solo el servicio realizado acredita 10 ValkyrianCoins. La prueba de sensibilidad no otorga coins.
- La compra de gift cards y el pago de adelantos se coordinan por WhatsApp; no hay pasarela de pago conectada.

La cuenta administradora se asigna en el servidor al correo `baka65311131@gmail.com`. WhatsApp Business usa el número **+591 57771146** y el Instagram es **@valkyrian_claws**. Los enlaces públicos no sincronizan mensajes con el asistente; para automatizar Instagram o WhatsApp se requiere configurar las APIs y webhooks oficiales de Meta.

El `Dockerfile` mantiene una opción independiente para ejecutar la API Express, pero no forma parte del despliegue de Cloudflare Pages.
