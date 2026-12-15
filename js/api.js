/**
 * CLIENTE API PARA GOOGLE APPS SCRIPT + RESPALDO LOCAL (MODO PRUEBA Y BORRADOR)
 *
 * Usa POST con Content-Type: text/plain;charset=utf-8 para evitar bloqueos CORS (OPTIONS preflight)
 * cuando la aplicación se aloja en GitHub Pages.
 */
(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    API_URL: 'inv_apps_script_url',
    RESPONSABLE: 'inv_responsable_nombre',
    LOCAL_DB: 'inv_local_demo_db_v1',
    DRAFT_PREFIX: 'inv_draft_'
  };

  const MESES_NOMBRES = [
    '1. Enero', '2. Febrero', '3. Marzo', '4. Abril',
    '5. Mayo', '6. Junio', '7. Julio', '8. Agosto',
    '9. Septiembre', '10. Octubre', '11. Noviembre', '12. Diciembre'
  ];

  function getApiUrl() {
    const saved = localStorage.getItem(STORAGE_KEYS.API_URL);
    if (saved !== null && saved.trim() !== '') {
      return saved.trim();
    }
    if (global.APP_CONFIG && global.APP_CONFIG.APPS_SCRIPT_URL) {
      return String(global.APP_CONFIG.APPS_SCRIPT_URL).trim();
    }
    return '';
  }

  function setApiUrl(url) {
    const clean = String(url || '').trim();
    if (clean) {
      localStorage.setItem(STORAGE_KEYS.API_URL, clean);
    } else {
      localStorage.removeItem(STORAGE_KEYS.API_URL);
    }
  }

  function isRemoteMode() {
    return Boolean(getApiUrl());
  }

  function buildDrivePathPreview(nombreProyecto, fechaStr) {
    const proy = (nombreProyecto || '[Proyecto]').trim();
    if (!fechaStr || fechaStr.indexOf('-') < 0) {
      return proy + ' / [Año] / [Mes]';
    }
    const parts = fechaStr.split('-');
    const anio = parts[0];
    const mesIdx = parseInt(parts[1], 10) - 1;
    const mesTexto = (mesIdx >= 0 && mesIdx < 12) ? MESES_NOMBRES[mesIdx] : '[Mes]';
    return proy + ' / ' + anio + ' / ' + mesTexto;
  }

  async function postRemote(payload) {
    const url = getApiUrl();
    if (!url) {
      throw new Error('No hay URL de Google Apps Script configurada.');
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload),
      redirect: 'follow'
    });

    if (!response.ok) {
      throw new Error('Error HTTP ' + response.status + ' al conectar con Apps Script.');
    }

    const data = await response.json();
    if (!data || data.ok === false) {
      throw new Error((data && data.error) ? data.error : 'Respuesta inválida del servidor Apps Script.');
    }
    return data;
  }

  // =========================================================
  // BASE DE DATOS LOCAL (PARA PRUEBAS ANTES DE CONECTAR DRIVE)
  // =========================================================
  function loadLocalDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_DB);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      // ignore
    }
    return { proyectos: [], inventarios: [], detalles: {}, fotos: {} };
  }

  function saveLocalDb(db) {
    localStorage.setItem(STORAGE_KEYS.LOCAL_DB, JSON.stringify(db));
  }

  // =========================================================
  // BORRADOR LOCAL AUTOMÁTICO (PROTECCIÓN CONTRA CAÍDA DE RED)
  // =========================================================
  function saveLocalDraft(idInventario, items) {
    if (!idInventario) return;
    try {
      localStorage.setItem(
        STORAGE_KEYS.DRAFT_PREFIX + idInventario,
        JSON.stringify({ updatedAt: new Date().toISOString(), items: items })
      );
    } catch (e) {
      // Si localStorage se llena, ignorar silenciosamente
    }
  }

  function getLocalDraft(idInventario) {
    if (!idInventario) return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.DRAFT_PREFIX + idInventario);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function clearLocalDraft(idInventario) {
    if (!idInventario) return;
    localStorage.removeItem(STORAGE_KEYS.DRAFT_PREFIX + idInventario);
  }

  // =========================================================
  // COMPRESIÓN DE FOTOS EN NAVEGADOR (PARA SUBIDA RÁPIDA A DRIVE)
  // =========================================================
  function compressImageFile(file) {
    const maxWidth = (global.APP_CONFIG && global.APP_CONFIG.PHOTO_MAX_WIDTH) || 1600;
    const quality = (global.APP_CONFIG && global.APP_CONFIG.PHOTO_QUALITY) || 0.8;

    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('No se pudo leer la imagen seleccionada.')); };
      reader.onload = function (ev) {
        const img = new Image();
        img.onerror = function () { reject(new Error('Formato de imagen no válido.')); };
        img.onload = function () {
          let width = img.width;
          let height = img.height;
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve({
            base64Data: dataUrl,
            mimeType: 'image/jpeg',
            originalName: file.name
          });
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // =========================================================
  // MÉTODOS PÚBLICOS UNIFICADOS (REMOTO APPS SCRIPT / LOCAL)
  // =========================================================
  async function ping() {
    if (isRemoteMode()) {
      return postRemote({ action: 'ping' });
    }
    return { ok: true, local: true, message: 'Modo Prueba Local activo' };
  }

  async function getInitData() {
    if (isRemoteMode()) {
      return postRemote({ action: 'getInitData' });
    }
    const db = loadLocalDb();
    return {
      ok: true,
      local: true,
      proyectos: db.proyectos,
      inventarios: db.inventarios.slice().reverse()
    };
  }

  async function saveProyecto(proyectoData) {
    if (isRemoteMode()) {
      return postRemote({
        action: 'saveProyecto',
        idProyecto: proyectoData.idProyecto || '',
        nombre: proyectoData.nombre,
        etapas: proyectoData.etapas,
        observaciones: proyectoData.observaciones || ''
      });
    }

    const db = loadLocalDb();
    const idProyecto = proyectoData.idProyecto || ('PROY-' + Date.now());
    const nuevo = {
      idProyecto: idProyecto,
      nombre: proyectoData.nombre.trim(),
      etapas: proyectoData.etapas,
      observaciones: (proyectoData.observaciones || '').trim(),
      carpetaId: '',
      carpetaUrl: '',
      fechaRegistro: new Date().toISOString().slice(0, 19).replace('T', ' ')
    };
    const idx = db.proyectos.findIndex(function (p) {
      return p.idProyecto === idProyecto || p.nombre.toLowerCase() === nuevo.nombre.toLowerCase();
    });
    if (idx >= 0) {
      nuevo.idProyecto = db.proyectos[idx].idProyecto;
      db.proyectos[idx] = nuevo;
    } else {
      db.proyectos.push(nuevo);
    }
    saveLocalDb(db);
    return { ok: true, local: true, proyecto: nuevo };
  }

  async function createInventario(payload) {
    if (isRemoteMode()) {
      return postRemote({
        action: 'createInventario',
        idProyecto: payload.idProyecto,
        nombreProyecto: payload.nombreProyecto,
        fechaInventario: payload.fechaInventario,
        responsable: payload.responsable,
        txtFileName: payload.txtFileName,
        txtRawContent: payload.txtRawContent,
        items: payload.items
      });
    }

    const db = loadLocalDb();
    const idInventario = 'INV-' + Date.now();
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const rutaSimulada = buildDrivePathPreview(payload.nombreProyecto, payload.fechaInventario);

    const header = {
      idInventario: idInventario,
      idProyecto: payload.idProyecto,
      nombreProyecto: payload.nombreProyecto,
      fechaInventario: payload.fechaInventario,
      responsable: payload.responsable,
      estado: 'En Proceso',
      archivoTxtNombre: payload.txtFileName,
      totalItems: payload.items.length,
      itemsRevisados: 0,
      itemsConDiferencia: 0,
      itemsNoContables: 0,
      spreadsheetInvUrl: '',
      carpetaMesId: '',
      carpetaMesUrl: '',
      carpetaFotosId: '',
      carpetaFotosUrl: '',
      archivoTxtUrl: '',
      pdfUrl: '',
      rutaSimulada: rutaSimulada,
      fechaCreacion: now,
      ultimaActualizacion: now
    };

    db.inventarios.push(header);
    db.detalles[idInventario] = payload.items;
    db.fotos[idInventario] = [];
    saveLocalDb(db);

    return {
      ok: true,
      local: true,
      idInventario: idInventario,
      rutaDrive: rutaSimulada + ' (Simulado en Modo Local)'
    };
  }

  async function getInventario(idInventario) {
    if (isRemoteMode()) {
      return postRemote({ action: 'getInventario', idInventario: idInventario });
    }
    const db = loadLocalDb();
    const header = db.inventarios.find(function (inv) { return inv.idInventario === idInventario; });
    if (!header) {
      throw new Error('Inventario no encontrado en almacenamiento local.');
    }
    return {
      ok: true,
      local: true,
      inventario: header,
      items: db.detalles[idInventario] || [],
      fotos: db.fotos[idInventario] || []
    };
  }

  async function saveAvance(payload) {
    if (isRemoteMode()) {
      const res = await postRemote({
        action: 'saveAvance',
        idInventario: payload.idInventario,
        responsable: payload.responsable,
        items: payload.items
      });
      clearLocalDraft(payload.idInventario);
      return res;
    }

    const db = loadLocalDb();
    const header = db.inventarios.find(function (inv) { return inv.idInventario === payload.idInventario; });
    if (!header) throw new Error('Inventario local no encontrado.');

    let revisados = 0;
    let conDif = 0;
    let noContables = 0;
    payload.items.forEach(function (it) {
      if (it.estadoItem !== 'PENDIENTE') revisados++;
      if (it.estadoItem === 'DIFERENCIA') conDif++;
      if (it.estadoItem === 'NO_CONTABLE' || it.noContable) noContables++;
    });

    db.detalles[payload.idInventario] = payload.items;
    header.totalItems = payload.items.length;
    header.itemsRevisados = revisados;
    header.itemsConDiferencia = conDif;
    header.itemsNoContables = noContables;
    if (payload.responsable) header.responsable = payload.responsable;
    header.ultimaActualizacion = new Date().toISOString().slice(0, 19).replace('T', ' ');
    saveLocalDb(db);
    clearLocalDraft(payload.idInventario);

    return {
      ok: true,
      local: true,
      totalItems: header.totalItems,
      itemsRevisados: revisados,
      itemsConDiferencia: conDif,
      itemsNoContables: noContables,
      ultimaActualizacion: header.ultimaActualizacion
    };
  }

  async function uploadFoto(payload) {
    if (isRemoteMode()) {
      return postRemote({
        action: 'uploadFoto',
        idInventario: payload.idInventario,
        filaIdx: payload.filaIdx || '',
        etapa: payload.etapa || '',
        codigoItem: payload.codigoItem || '',
        descripcionFoto: payload.descripcionFoto || '',
        responsable: payload.responsable || '',
        mimeType: payload.mimeType || 'image/jpeg',
        base64Data: payload.base64Data
      });
    }

    // En modo prueba local solo guardamos la referencia sin llenar localStorage con imágenes grandes
    const db = loadLocalDb();
    const list = db.fotos[payload.idInventario] || [];
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const fotoObj = {
      idFoto: 'FOTO-' + Date.now(),
      idInventario: payload.idInventario,
      etapa: payload.etapa || '',
      codigoItem: payload.codigoItem || '',
      descripcionFoto: payload.descripcionFoto || '',
      nombreArchivo: (payload.etapa || 'GEN') + '_' + (payload.codigoItem || 'FOTO') + '_' + stamp + '.jpg',
      driveFileUrl: '',
      responsable: payload.responsable || '',
      fechaHora: new Date().toISOString().slice(0, 19).replace('T', ' ')
    };
    list.push(fotoObj);
    db.fotos[payload.idInventario] = list;

    if (payload.filaIdx && db.detalles[payload.idInventario]) {
      const target = db.detalles[payload.idInventario].find(function (i) { return Number(i.filaIdx) === Number(payload.filaIdx); });
      if (target) target.fotosCount = Number(target.fotosCount || 0) + 1;
    }
    saveLocalDb(db);

    return { ok: true, local: true, foto: fotoObj };
  }

  async function generarPdf(payload) {
    if (isRemoteMode()) {
      const res = await postRemote({
        action: 'generarPdf',
        idInventario: payload.idInventario,
        responsable: payload.responsable,
        items: payload.items
      });
      clearLocalDraft(payload.idInventario);
      return res;
    }

    await saveAvance(payload);
    const db = loadLocalDb();
    const header = db.inventarios.find(function (inv) { return inv.idInventario === payload.idInventario; });
    if (header) {
      header.estado = 'Finalizado';
      saveLocalDb(db);
    }

    return {
      ok: true,
      local: true,
      pdfFileName: 'Inventario_' + (header ? header.nombreProyecto : '') + '_' + (header ? header.fechaInventario : '') + '.pdf',
      pdfUrl: '',
      estado: 'Finalizado'
    };
  }

  global.Api = {
    STORAGE_KEYS: STORAGE_KEYS,
    getApiUrl: getApiUrl,
    setApiUrl: setApiUrl,
    isRemoteMode: isRemoteMode,
    buildDrivePathPreview: buildDrivePathPreview,
    saveLocalDraft: saveLocalDraft,
    getLocalDraft: getLocalDraft,
    clearLocalDraft: clearLocalDraft,
    compressImageFile: compressImageFile,
    ping: ping,
    getInitData: getInitData,
    saveProyecto: saveProyecto,
    createInventario: createInventario,
    getInventario: getInventario,
    saveAvance: saveAvance,
    uploadFoto: uploadFoto,
    generarPdf: generarPdf
  };
})(window);
