# Sistema de Control de Inventarios de Obra (GitHub Pages + Google Apps Script)

Aplicación web para gestionar proyectos por etapas (`E1`, `E2`, `E3`...), cargar archivos `.txt` de inventario exportados, diligenciar conteos físicos desde cualquier dispositivo, adjuntar registro fotográfico y guardar el acta final en PDF directamente en Google Drive.

---

## Estructura del Proyecto

- `index.html`: Interfaz principal lista para publicar en **GitHub Pages**.
- `css/styles.css`: Estilos funcionales base adaptables a PC, tablet y celular.
- `js/config.js`: Configuración de la URL del Web App de Google Apps Script.
- `js/txtParser.js`: Lector del archivo `.txt` (soporta Windows-1252 y UTF-8, limpia comillas, extrae etapas y **descarta automáticamente las familias 90s**).
- `js/api.js`: Cliente de comunicación con Apps Script (sin bloqueo CORS) + borrador local + modo de prueba local.
- `js/app.js`: Lógica de proyectos, filtros, validaciones de conteo y carga de fotos.
- `appscript/Code.gs`: Código backend para pegar en el editor de **Google Apps Script** vinculado a tu Google Sheet.

---

## Jerarquía Automática en Google Drive

El **Google Sheet Maestro** (en la carpeta principal) solo almacena el catálogo de `Proyectos` y un índice ligero de `Inventarios` (1 fila por inventario), por lo que nunca se satura. Por cada nuevo inventario se crea un **Google Sheet independiente** dentro de la carpeta del mes correspondiente:

```text
📁 [Carpeta donde vive el Google Sheet Maestro]
 ├── 📊 Google Sheet Maestro (solo pestañas Proyectos e Inventarios)
 └── 📁 [Nombre del Proyecto]
      └── 📁 [Año]  (ej. 2026)
           └── 📁 [N. Mes]  (ej. 1. Enero, 2. Febrero ... 12. Diciembre)
                ├── 📊 Inventario_Proyecto_DD-MM-AAAA  (Google Sheet exclusivo de este inventario)
                ├── 📄 YYYYMMDD_HHMMSS_archivo_origen.txt
                ├── 📑 Inventario_Proyecto_Fecha.pdf   (se guarda únicamente en Drive)
                └── 📁 Registro Fotografico
                     ├── 🖼️ E1_62035_SIKADUR_20261215_105500.jpg
                     └── 🖼️ GENERAL_Bodega_20261215_105630.jpg
```

---

## Paso 1: Configurar Google Sheets y Apps Script

1. Crea una hoja de cálculo nueva en **Google Sheets** y guárdala dentro de la carpeta de **Google Drive** donde quieras que se organicen los inventarios.
2. En el menú superior de Google Sheets, abre **Extensiones > Apps Script**.
3. Borra el contenido inicial de `Código.gs` y pega todo el contenido de `appscript/Code.gs`.
4. Guarda el proyecto (`Ctrl + S`).
5. Haz clic arriba a la derecha en **Implementar > Nueva implementación**:
   - En **Seleccionar tipo** (ícono de engranaje), elige **Aplicación web**.
   - **Ejecutar como:** `Yo` (tu cuenta de Google).
   - **Quién tiene acceso:** `Cualquier persona` *(indispensable para que GitHub Pages pueda enviar y recibir datos)*.
6. Haz clic en **Implementar**, autoriza los permisos de Google Sheets y Google Drive cuando Google lo solicite, y **copia la URL de la aplicación web** (termina en `/exec`).

> **Nota:** Cada vez que modifiques `Code.gs` en el futuro, ve a **Implementar > Administrar implementaciones > Editar (lápiz) > Versión: Nueva versión > Implementar** para aplicar cambios conservando la misma URL.

---

## Paso 2: Probar Localmente o Publicar en GitHub Pages

### Para probar de inmediato en tu computador
1. Abre `index.html` en tu navegador.
2. Puedes probar toda la lógica de inmediato en **Modo Prueba Local**, o hacer clic en **Configurar API** (arriba a la derecha) y pegar la URL `/exec` de tu Apps Script para guardar directamente en tu Google Sheet y Google Drive.

### Para dejarlo montado en GitHub Pages
1. Abre `js/config.js` y pega tu URL en `APPS_SCRIPT_URL`:
   ```js
   window.APP_CONFIG = {
     APPS_SCRIPT_URL: 'https://script.google.com/macros/s/TU_ID_DE_IMPLEMENTACION/exec',
     PHOTO_MAX_WIDTH: 1600,
     PHOTO_QUALITY: 0.8
   };
   ```
2. Sube los archivos a un repositorio de GitHub (`index.html`, `css/`, `js/`, `appscript/`).
3. En GitHub ve a **Settings > Pages**, en **Source** elige `Deploy from a branch`, selecciona la rama `main` y carpeta `/ (root)`, y guarda.
4. En 1 minuto tendrás el enlace público `https://tu-usuario.github.io/tu-repo/` accesible desde cualquier celular, tablet o computador.
