# La cuenta del calor: versión de prueba en GitHub Pages

Esta carpeta es la web completa del prototipo. No necesita servidor propio, compilación ni base de datos: todo el cálculo ocurre en el teléfono de quien la usa y nada se envía a ningún lado.

## Qué contiene

- `index.html`: la página.
- `ui/`: interfaz, estilos e ilustraciones.
- `src/`: motor tarifario y escenarios (los mismos que pasan las pruebas automáticas).
- `data/`: tarifas oficiales versionadas, con fuente y vigencia. `data/indice.json` lista los archivos que carga la página.
- `.nojekyll`: evita que GitHub Pages procese los archivos. No lo borres.

No incluye pruebas, notas de auditoría, recibos ni datos personales.

## Publicar en GitHub Pages (unos 5 minutos)

1. En GitHub, crea un repositorio nuevo, por ejemplo `la-cuenta-del-calor`. En una cuenta gratuita, GitHub Pages solo funciona con repositorios públicos.
2. En el repositorio, elige **Add file → Upload files** y arrastra **el contenido** de esta carpeta (no la carpeta). `index.html` debe quedar en la raíz. Si `.nojekyll` no se ve al arrastrar, créalo con **Add file → Create new file**, con ese nombre y vacío.
3. Pulsa **Commit changes**.
4. Ve a **Settings → Pages**. En **Build and deployment**, elige **Deploy from a branch**, la rama `main` y la carpeta `/ (root)`. Pulsa **Save**.
5. Espera uno o dos minutos y recarga esa pantalla. Aparecerá la dirección, con la forma `https://TU-USUARIO.github.io/la-cuenta-del-calor/`.

## Comprobar antes de compartir

Abre la dirección en el móvil y revisa:

1. La cabecera dice «Especial - La cuenta del calor (Prototipo)».
2. Toca Ventiladores, luego De pedestal: aparece la tarjeta y la barra inferior muestra un gasto.
3. Elige Luz del Sur o Pluz: la cifra amarilla muestra el gasto adicional.

Si la página se queda en blanco, revisa que `index.html` y las carpetas `ui`, `src` y `data` estén en la raíz del repositorio.

## Probarla en tu computadora

No funciona con doble clic sobre `index.html`, porque el navegador bloquea los módulos sin servidor. En una terminal, dentro de esta carpeta:

```
python3 -m http.server 8000
```

Luego abre `http://localhost:8000`.

## Antes de compartir el enlace

- Cualquiera que tenga la dirección puede abrir la página. GitHub Pages no tiene contraseña.
- Para que los buscadores no la indexen durante la prueba, puedes agregar esta línea dentro de `<head>` en `index.html`. No cambia nada visible:

```
<meta name="robots" content="noindex">
```

- Las cifras son estimaciones en validación: la página lo dice en la cabecera y junto al resultado.

## Fechas que exigen actualizar datos

- **Enero de 2027:** UIT 2027 (aporte rural). Mientras no se cargue, la página usa la UIT 2026 y lo avisa.
- **4 de febrero de 2027:** vencen los pliegos cargados. Desde esa fecha la página avisa que usa el último pliego disponible.

Para cargar un pliego nuevo, agrega su archivo en `data/pliegos/`, regístralo en `data/indice.json` y corre las pruebas del proyecto (`npm test`) antes de subirlo.
