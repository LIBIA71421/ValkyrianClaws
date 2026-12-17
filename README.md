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

`npm run dev` inicia Vite y la API Express con SQLite. La base local y las imágenes se guardan en `data/`, excluida de Git. Para probar Pages Functions y bindings de Cloudflare localmente, configura los bindings de Wrangler y ejecuta `npm run pages:dev`.

El inicio de sesión local muestra el código de acceso en el formulario. La API Express de desarrollo puede usar un asistente simulado; el asistente LLM se ejecuta en Workers AI en Cloudflare.

## Despliegue en Cloudflare Pages

El frontend y la API se despliegan juntos en Cloudflare Pages. D1 guarda las reservas, cuentas y fotos; Workers AI atiende el asistente. No hace falta crear un bucket R2 ni agregar una tarjeta para guardar imágenes. GitHub conserva el código fuente; el backend no se ejecuta en GitHub Pages.

1. La base D1 ya está creada. Su ID está en `wrangler.jsonc`; no es una credencial.
2. Aplica las migraciones a D1:

   ```bash
   npm run d1:apply:remote
   ```
3. En Cloudflare Pages, crea un proyecto conectado al repositorio de GitHub `libia71421/valkyrianclaws`, con `main` como rama de producción, `npm run build` como comando de compilación y `dist` como directorio de salida. Añade el binding D1 con nombre `DB` y selecciona la base existente; añade Workers AI con nombre `AI` desde la configuración de Functions. Las fotos se almacenan en D1, sin binding adicional.
4. En la configuración de variables y secretos de Pages, define `ADMIN_EMAIL=baka65311131@gmail.com`, `SESSION_SECRET` (secreto aleatorio de al menos 32 caracteres), `RESEND_API_KEY` y `EMAIL_FROM` (dirección verificada en Resend). Mantén `DEV_LOGIN_CODE` sin configurar en producción.
5. Guarda los cambios y despliega. El sitio quedará disponible en el dominio `*.pages.dev`; los siguientes cambios en `main` se publican automáticamente.

También se puede hacer un despliegue manual con `npm run pages:deploy`, después de configurar la cuenta y los bindings. Para probar localmente el sitio Pages se usan `npm run pages:dev` y las migraciones locales `npm run d1:apply:local`. Workers AI no tiene simulación local: probarlo requiere iniciar sesión con Wrangler y conectarse a Cloudflare; las inferencias son remotas y pueden consumir cuota. Cada foto de Pages tiene un máximo de 1.5 MB para respetar el límite de tamaño de fila de D1. No compartas un token de Cloudflare para que otra persona lo configure.

No compartas contraseñas, códigos, tokens ni secretos en el chat o en el repositorio.

## Políticas de agenda y fidelidad

- Solo se ofrecen servicios de acrílico: esculpido o baño de acrílico, de lunes a viernes a las 7:00 a. m., con un turno por día.
- La prueba de sensibilidad cuesta Bs 25 y reserva dos turnos consecutivos entre lunes y jueves. Se cobra una vez; el segundo día corresponde al servicio. No diagnostica alergias.
- El adelanto es Bs 30. Si una cita confirmada se cancela, se conserva como crédito para reprogramar, sin devolución. El crédito puede aplicarse al adelanto de una nueva reserva.
- Solo el servicio realizado acredita 10 ValkyrianCoins. La prueba de sensibilidad no otorga coins.
- La compra de gift cards y el pago de adelantos se coordinan por WhatsApp; no hay pasarela de pago conectada.

La cuenta administradora se asigna en el servidor al correo `baka65311131@gmail.com`. WhatsApp Business usa el número **+591 57771146** y el Instagram es **@valkyrian_claws**. Los enlaces públicos no sincronizan mensajes con el asistente; para automatizar Instagram o WhatsApp se requiere configurar las APIs y webhooks oficiales de Meta.

El `Dockerfile` mantiene una opción independiente para ejecutar la API Express, pero no forma parte del despliegue de Cloudflare Pages.
