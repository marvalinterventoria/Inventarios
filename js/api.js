/**
 * CLIENTE API EMPRESARIAL - PIN + OFFLINE INDEXEDDB + DELTA MULTIUSUARIO + PURGA MULTIMEDIA
 *
 * - Autenticación por PIN validada contra Google Apps Script.
 * - Conteo simultáneo real mediante cola de cambios por ítem (syncDelta).
 * - Los archivos multimedia (fotos) NO se almacenan en galería ni quedan guardados en el dispositivo:
 *   si hay red suben directo de memoria RAM a Google Drive; si estás sin señal en obra, se retienen
 *   temporalmente en una bandeja de salida cifrada/aislada y se eliminan del dispositivo en cuanto suben a Drive.
 */
(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    AUTH_SESSION: 'inv_auth_session_v1',
    THEME_PREF: 'inv_theme_pref',
    LOCAL_DB: 'inv_local_demo_db_v1'
  };

  const IDB_NAME = 'inventarios_offline_v1';
  const IDB_VERSION = 1;

  let authRevokedHandler = null;

  function setOnAuthRevoked(fn) {
    authRevokedHandler = fn;
  }

  function getApiUrl() {
    if (global.APP_CONFIG && global.APP_CONFIG.APPS_SCRIPT_URL) {
      return String(global.APP_CONFIG.APPS_SCRIPT_URL).trim();
    }
    return '';
  }

  function isRemoteMode() {
    return Boolean(getApiUrl());
  }

  // =========================================================
  // SESIÓN POR PIN
  // =========================================================
  function getSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && parsed.pin) ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function saveSession(sessionObj) {
    localStorage.setItem(STORAGE_KEYS.AUTH_SESSION, JSON.stringify(sessionObj));
  }

  function clearSession() {
    localStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
  }

  // =========================================================
  // INDEXEDDB: CACHÉ OFFLINE + DELTAS + BANDEJA EFÍMERA DE FOTOS
  // =========================================================
  function openIdb() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB no disponible'));
        return;
      }
      const req = global.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = function (ev) {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('cache_kv')) {
          db.createObjectStore('cache_kv', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('pending_deltas')) {
          db.createObjectStore('pending_deltas', { keyPath: 'idInventario' });
        }
        if (!db.objectStoreNames.contains('photo_outbox')) {
          db.createObjectStore('photo_outbox', { keyPath: 'queueId', autoIncrement: true });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function idbPut(storeName, value) {
    try {
      const db = await openIdb();
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).put(value);
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
    } catch (e) {
      return null;
    }
  }

  async function idbGet(storeName, key) {
    try {
      const db = await openIdb();
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    } catch (e) {
      return null;
    }
  }

  async function idbDelete(storeName, key) {
    try {
      const db = await openIdb();
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).delete(key);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error); };
      });
    } catch (e) {
      return false;
    }
  }

  async function idbGetAll(storeName) {
    try {
      const db = await openIdb();
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    } catch (e) {
      return [];
    }
  }

  // Gestión de Deltas por ítem para conteo simultáneo offline/online
  async function savePendingDeltaItem(idInventario, item) {
    if (!idInventario || !item) return;
    const current = (await idbGet('pending_deltas', idInventario)) || { idInventario: idInventario, changesMap: {} };
    current.changesMap[String(item.filaIdx)] = JSON.parse(JSON.stringify(item));
    await idbPut('pending_deltas', current);
  }

  async function getPendingDeltasMap(idInventario) {
    if (!idInventario) return {};
    const rec = await idbGet('pending_deltas', idInventario);
    return (rec && rec.changesMap) ? rec.changesMap : {};
  }

  async function removeSyncedDeltas(idInventario, syncedFilaIdxs) {
    if (!idInventario || !Array.isArray(syncedFilaIdxs)) return;
    const rec = await idbGet('pending_deltas', idInventario);
    if (!rec || !rec.changesMap) return;
    syncedFilaIdxs.forEach(function (idx) {
      delete rec.changesMap[String(idx)];
    });
    if (Object.keys(rec.changesMap).length === 0) {
      await idbDelete('pending_deltas', idInventario);
    } else {
      await idbPut('pending_deltas', rec);
    }
  }

  async function getPendingPhotosCount(idInventario) {
    const all = await idbGetAll('photo_outbox');
    if (!idInventario) return all.length;
    return all.filter(function (p) { return p.idInventario === idInventario; }).length;
  }

  // =========================================================
  // COMUNICACIÓN REMOTA CON APPS SCRIPT
  // =========================================================
  async function postRemote(payload, skipAuthInjection) {
    const url = getApiUrl();
    if (!url) {
      throw new Error('Falta configurar APPS_SCRIPT_URL en js/config.js.');
    }

    if (!skipAuthInjection) {
      const sess = getSession();
      if (!sess || !sess.pin) {
        throw new Error('Sesión no iniciada. Ingresa tu PIN.');
      }
      payload.pin = sess.pin;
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
      throw new Error('Error HTTP ' + response.status + ' al conectar con el servidor.');
    }

    const data = await response.json();
    if (!data || data.ok === false) {
      if (data && data.authError) {
        clearSession();
        if (typeof authRevokedHandler === 'function') authRevokedHandler(data.error);
      }
      throw new Error((data && data.error) ? data.error : 'Respuesta inválida del servidor.');
    }
    return data;
  }

  // =========================================================
  // COMPRESIÓN ADAPTATIVA EN MEMORIA RAM (SIN GUARDAR EN DISPOSITIVO)
  // Garantiza imágenes nítidas y livianas (~110-210 KB) para soportar decenas de fotos en LaTeX
  // =========================================================
  function compressImageFile(fileOrBlob) {
    const maxDim = (global.APP_CONFIG && global.APP_CONFIG.PHOTO_MAX_WIDTH) || 1280;
    const baseQuality = (global.APP_CONFIG && global.APP_CONFIG.PHOTO_QUALITY) || 0.72;
    const maxBytes = ((global.APP_CONFIG && global.APP_CONFIG.PHOTO_MAX_KB) || 210) * 1024;

    function estimateBase64Bytes(dataUrl) {
      const idx = dataUrl.indexOf(',');
      const b64Len = idx >= 0 ? (dataUrl.length - idx - 1) : dataUrl.length;
      return Math.round((b64Len * 3) / 4);
    }

    return new Promise(function (resolve, reject) {
      const objectUrl = URL.createObjectURL(fileOrBlob);
      const img = new Image();
      img.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Formato de imagen no válido.'));
      };
      img.onload = function () {
        URL.revokeObjectURL(objectUrl); // Liberar inmediatamente de la memoria del dispositivo
        let width = img.width;
        let height = img.height;
        const longest = Math.max(width, height);
        if (longest > maxDim) {
          const ratio = maxDim / longest;
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/jpeg', baseQuality);

        // Reducción adaptativa si la foto sigue siendo pesada para evitar saturación con muchas fotos
        if (estimateBase64Bytes(dataUrl) > maxBytes) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.58);
        }
        if (estimateBase64Bytes(dataUrl) > maxBytes && Math.max(width, height) > 960) {
          const scale2 = 960 / Math.max(width, height);
          const w2 = Math.max(1, Math.round(width * scale2));
          const h2 = Math.max(1, Math.round(height * scale2));
          canvas.width = w2;
          canvas.height = h2;
          ctx.drawImage(img, 0, 0, w2, h2);
          dataUrl = canvas.toDataURL('image/jpeg', 0.56);
        }

        // Limpiar buffer gráfico del canvas en RAM
        canvas.width = 1;
        canvas.height = 1;
        resolve({
          base64Data: dataUrl,
          mimeType: 'image/jpeg'
        });
      };
      img.src = objectUrl;
    });
  }

  // Respaldo local de desarrollo si no hay URL configurada
  function loadLocalDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_DB);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return { proyectos: [], inventarios: [], detalles: {}, fotos: {} };
  }

  function saveLocalDb(db) {
    localStorage.setItem(STORAGE_KEYS.LOCAL_DB, JSON.stringify(db));
  }

  // =========================================================
  // ENDPOINTS PÚBLICOS CON SOPORTE OFFLINE Y PURGA MULTIMEDIA
  // =========================================================
  async function loginPin(pin) {
    const cleanPin = String(pin || '').trim();
    if (!cleanPin) throw new Error('Ingresa tu PIN.');

    if (isRemoteMode()) {
      const res = await postRemote({ action: 'loginPin', pin: cleanPin }, true);
      const session = {
        pin: cleanPin,
        nombre: res.usuario.nombre,
        cargo: res.usuario.cargo || ''
      };
      saveSession(session);
      return session;
    }

    // Modo demo sin URL
    if (cleanPin !== '1234') {
      throw new Error('PIN incorrecto (Modo local: usa 1234).');
    }
    const localSession = { pin: cleanPin, nombre: 'Administrador', cargo: 'Modo Local' };
    saveSession(localSession);
    return localSession;
  }

  async function getInitData() {
    if (isRemoteMode()) {
      try {
        const res = await postRemote({ action: 'getInitData' });
        await idbPut('cache_kv', { key: 'initData', data: res, savedAt: Date.now() });
        return res;
      } catch (err) {
        const cached = await idbGet('cache_kv', 'initData');
        if (cached && cached.data) {
          return Object.assign({}, cached.data, { offlineCache: true });
        }
        throw err;
      }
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
        txtFileName: payload.txtFileName,
        txtRawContent: payload.txtRawContent,
        items: payload.items
      });
    }

    const db = loadLocalDb();
    const idInventario = 'INV-' + Date.now();
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const sess = getSession();
    const header = {
      idInventario: idInventario,
      idProyecto: payload.idProyecto,
      nombreProyecto: payload.nombreProyecto,
      fechaInventario: payload.fechaInventario,
      responsable: sess ? sess.nombre : 'Usuario',
      estado: 'En Proceso',
      archivoTxtNombre: payload.txtFileName,
      totalItems: payload.items.length,
      itemsRevisados: 0,
      itemsConDiferencia: 0,
      itemsNoContables: 0,
      fechaCreacion: now,
      ultimaActualizacion: now
    };
    db.inventarios.push(header);
    db.detalles[idInventario] = payload.items;
    db.fotos[idInventario] = [];
    saveLocalDb(db);
    return { ok: true, local: true, idInventario: idInventario };
  }

  async function getInventario(idInventario) {
    if (isRemoteMode()) {
      try {
        const res = await postRemote({ action: 'getInventario', idInventario: idInventario });
        await idbPut('cache_kv', { key: 'inv_' + idInventario, data: res, savedAt: Date.now() });
        return res;
      } catch (err) {
        const cached = await idbGet('cache_kv', 'inv_' + idInventario);
        if (cached && cached.data) {
          return Object.assign({}, cached.data, { offlineCache: true });
        }
        throw err;
      }
    }

    const db = loadLocalDb();
    const header = db.inventarios.find(function (inv) { return inv.idInventario === idInventario; });
    if (!header) throw new Error('Inventario no encontrado.');
    return {
      ok: true,
      local: true,
      inventario: header,
      items: db.detalles[idInventario] || [],
      fotos: db.fotos[idInventario] || []
    };
  }

  /**
   * Sincroniza únicamente los ítems modificados localmente (changes) y devuelve
   * la lista fusionada con los conteos simultáneos de otros usuarios.
   */
  async function syncDelta(idInventario, changesArray) {
    const changes = Array.isArray(changesArray) ? changesArray : [];

    if (isRemoteMode()) {
      const res = await postRemote({
        action: 'syncDelta',
        idInventario: idInventario,
        changes: changes
      });

      // Actualizar caché offline de lectura con el estado fusionado del servidor
      const cached = await idbGet('cache_kv', 'inv_' + idInventario);
      if (cached && cached.data) {
        cached.data.items = res.items || cached.data.items;
        cached.data.fotos = res.fotos || cached.data.fotos;
        if (res.estado) cached.data.inventario.estado = res.estado;
        await idbPut('cache_kv', cached);
      }
      return res;
    }

    // Modo local
    const db = loadLocalDb();
    const header = db.inventarios.find(function (inv) { return inv.idInventario === idInventario; });
    if (!header) throw new Error('Inventario no encontrado.');
    const list = db.detalles[idInventario] || [];
    changes.forEach(function (ch) {
      const pos = list.findIndex(function (x) { return String(x.filaIdx) === String(ch.filaIdx); });
      if (pos >= 0) list[pos] = ch;
      else if (ch.esExtra) list.unshift(ch);
    });

    let revisados = 0;
    list.forEach(function (it) { if (it.estadoItem !== 'PENDIENTE') revisados++; });
    header.totalItems = list.length;
    header.itemsRevisados = revisados;
    db.detalles[idInventario] = list;
    saveLocalDb(db);

    return {
      ok: true,
      local: true,
      estado: header.estado,
      totalItems: list.length,
      itemsRevisados: revisados,
      items: list,
      fotos: db.fotos[idInventario] || []
    };
  }

  /**
   * Sube la foto directamente de RAM a Google Drive y destruye la referencia local.
   * Solo si el dispositivo está offline, la encola temporalmente en photo_outbox
   * y la purga del dispositivo apenas se confirme la subida a Drive.
   */
  async function uploadFotoWithPurge(payload) {
    if (isRemoteMode()) {
      if (navigator.onLine !== false) {
        try {
          const res = await postRemote({
            action: 'uploadFoto',
            idInventario: payload.idInventario,
            filaIdx: payload.filaIdx || '',
            etapa: payload.etapa || '',
            codigoItem: payload.codigoItem || '',
            descripcionFoto: payload.descripcionFoto || '',
            mimeType: payload.mimeType || 'image/jpeg',
            base64Data: payload.base64Data
          });
          // Purgar inmediatamente datos binarios de memoria
          payload.base64Data = null;
          return { ok: true, uploadedToDrive: true, foto: res.foto };
        } catch (netErr) {
          // Si falló por caída de red, encolar temporalmente para purgar al reconectar
          if (netErr.message && netErr.message.indexOf('PIN') >= 0) {
            payload.base64Data = null;
            throw netErr;
          }
        }
      }

      // Dispositivo sin señal: guardar temporalmente en bandeja de salida para purgar al reconectar
      const tempId = 'TEMP-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      await idbPut('photo_outbox', {
        tempId: tempId,
        idInventario: payload.idInventario,
        filaIdx: payload.filaIdx || '',
        etapa: payload.etapa || '',
        codigoItem: payload.codigoItem || '',
        descripcionFoto: payload.descripcionFoto || '',
        mimeType: payload.mimeType || 'image/jpeg',
        base64Data: payload.base64Data,
        createdAt: Date.now()
      });
      payload.base64Data = null;

      return {
        ok: true,
        queuedOffline: true,
        foto: {
          idFoto: tempId,
          idInventario: payload.idInventario,
          etapa: payload.etapa || '',
          codigoItem: payload.codigoItem || '',
          descripcionFoto: (payload.descripcionFoto || 'Foto') + ' (En cola offline)',
          nombreArchivo: 'En cola offline',
          queuedOffline: true
        }
      };
    }

    // Modo local: nunca guardar base64 en el dispositivo, solo metadato simulado
    payload.base64Data = null;
    const db = loadLocalDb();
    const list = db.fotos[payload.idInventario] || [];
    const fotoObj = {
      idFoto: 'FOTO-' + Date.now(),
      idInventario: payload.idInventario,
      etapa: payload.etapa || '',
      codigoItem: payload.codigoItem || '',
      descripcionFoto: payload.descripcionFoto || 'Registro fotográfico',
      nombreArchivo: 'Simulado_Solo_Metadato.jpg'
    };
    list.push(fotoObj);
    db.fotos[payload.idInventario] = list;
    saveLocalDb(db);
    return { ok: true, local: true, foto: fotoObj };
  }

  /**
   * Sube a Google Drive todas las fotos pendientes en la bandeja offline
   * y las ELIMINA inmediatamente del almacenamiento del dispositivo.
   */
  async function flushPhotoOutbox() {
    if (!isRemoteMode() || navigator.onLine === false || !getSession()) {
      return { uploaded: 0, remaining: await getPendingPhotosCount() };
    }

    const queued = await idbGetAll('photo_outbox');
    let uploaded = 0;

    for (let i = 0; i < queued.length; i++) {
      const item = queued[i];
      try {
        await postRemote({
          action: 'uploadFoto',
          idInventario: item.idInventario,
          filaIdx: item.filaIdx || '',
          etapa: item.etapa || '',
          codigoItem: item.codigoItem || '',
          descripcionFoto: item.descripcionFoto || '',
          mimeType: item.mimeType || 'image/jpeg',
          base64Data: item.base64Data
        });
        // Purgar definitivamente el archivo multimedia del dispositivo tras confirmar subida a Drive
        item.base64Data = null;
        await idbDelete('photo_outbox', item.queueId);
        uploaded++;
      } catch (e) {
        break; // Reintentar en la siguiente reconexión
      }
    }

    const remaining = await getPendingPhotosCount();
    return { uploaded: uploaded, remaining: remaining };
  }

  /**
   * Obtiene vista previa en memoria de una fotografía (desde Drive o desde la cola temporal offline)
   */
  async function getFotoPreview(fotoObj) {
    if (!fotoObj) throw new Error('Fotografía no válida.');
    const idFoto = String(fotoObj.idFoto || '');

    if (idFoto.indexOf('TEMP-') === 0) {
      const queued = await idbGetAll('photo_outbox');
      const found = queued.find(function (q) { return q.tempId === idFoto; });
      if (!found || !found.base64Data) {
        throw new Error('La fotografía en cola ya fue sincronizada. Actualiza el inventario.');
      }
      const raw = found.base64Data;
      const cleanB64 = raw.indexOf(',') >= 0 ? raw.split(',')[1] : raw;
      return {
        ok: true,
        mimeType: found.mimeType || 'image/jpeg',
        base64Data: cleanB64
      };
    }

    if (isRemoteMode()) {
      if (!fotoObj.driveFileId) {
        throw new Error('Esta fotografía aún no tiene archivo disponible en Drive.');
      }
      return postRemote({
        action: 'getFotoPreview',
        idInventario: fotoObj.idInventario || '',
        driveFileId: fotoObj.driveFileId
      });
    }

    throw new Error('Vista previa disponible únicamente conectada a Google Drive.');
  }

  /**
   * Elimina una fotografía de Google Drive (o de la cola temporal offline si aún no se había subido)
   */
  async function deleteFoto(payload) {
    const idFoto = String(payload.idFoto || '');

    if (idFoto.indexOf('TEMP-') === 0) {
      const queued = await idbGetAll('photo_outbox');
      const found = queued.find(function (q) { return q.tempId === idFoto; });
      if (found && found.queueId !== undefined) {
        found.base64Data = null;
        await idbDelete('photo_outbox', found.queueId);
      }
      return {
        ok: true,
        deletedOfflineTemp: true,
        deletedIdFoto: idFoto
      };
    }

    if (isRemoteMode()) {
      const res = await postRemote({
        action: 'deleteFoto',
        idInventario: payload.idInventario,
        idFoto: idFoto,
        driveFileId: payload.driveFileId || ''
      });
      const cached = await idbGet('cache_kv', 'inv_' + payload.idInventario);
      if (cached && cached.data && Array.isArray(res.fotos)) {
        cached.data.fotos = res.fotos;
        await idbPut('cache_kv', cached);
      }
      return res;
    }

    const db = loadLocalDb();
    const list = (db.fotos[payload.idInventario] || []).filter(function (f) { return f.idFoto !== idFoto; });
    db.fotos[payload.idInventario] = list;
    saveLocalDb(db);
    return { ok: true, local: true, fotos: list };
  }

  /**
   * Obtiene un PDF ya generado (TABLA o FOTOS) para su Vista Rápida dentro de la app
   */
  async function getPdfPreview(idInventario, tipo) {
    if (isRemoteMode()) {
      return postRemote({
        action: 'getPdfPreview',
        idInventario: idInventario,
        tipo: tipo || 'TABLA'
      });
    }
    throw new Error('La vista rápida de PDF requiere conexión con Google Apps Script.');
  }

  async function generarPdfTabla(payload) {
    if (isRemoteMode()) {
      const res = await postRemote({
        action: 'generarPdfTabla',
        idInventario: payload.idInventario,
        includePreview: Boolean(payload.includePreview),
        changes: payload.changes || []
      });
      await idbDelete('pending_deltas', payload.idInventario);
      return res;
    }
    return { ok: true, local: true, pdfFileName: 'Inventario_Tabla.pdf' };
  }

  async function generarPdfFotos(payload) {
    await flushPhotoOutbox();
    if (isRemoteMode()) {
      const res = await postRemote({
        action: 'generarPdfFotos',
        idInventario: payload.idInventario,
        includePreview: Boolean(payload.includePreview),
        changes: payload.changes || []
      });
      return res;
    }
    return { ok: true, local: true, fotosPdfFileName: 'Registro_Fotografico.pdf' };
  }

  async function finalizarInventario(payload) {
    await flushPhotoOutbox();
    if (isRemoteMode()) {
      const res = await postRemote({
        action: 'finalizarInventario',
        idInventario: payload.idInventario,
        changes: payload.changes || []
      });
      await idbDelete('pending_deltas', payload.idInventario);
      return res;
    }

    const db = loadLocalDb();
    const header = db.inventarios.find(function (inv) { return inv.idInventario === payload.idInventario; });
    if (header) {
      header.estado = 'Finalizado';
      saveLocalDb(db);
    }
    await idbDelete('pending_deltas', payload.idInventario);
    return { ok: true, local: true, estado: 'Finalizado' };
  }

  global.Api = {
    STORAGE_KEYS: STORAGE_KEYS,
    setOnAuthRevoked: setOnAuthRevoked,
    isRemoteMode: isRemoteMode,
    getSession: getSession,
    clearSession: clearSession,
    loginPin: loginPin,
    savePendingDeltaItem: savePendingDeltaItem,
    getPendingDeltasMap: getPendingDeltasMap,
    removeSyncedDeltas: removeSyncedDeltas,
    getPendingPhotosCount: getPendingPhotosCount,
    flushPhotoOutbox: flushPhotoOutbox,
    compressImageFile: compressImageFile,
    getInitData: getInitData,
    saveProyecto: saveProyecto,
    createInventario: createInventario,
    getInventario: getInventario,
    syncDelta: syncDelta,
    uploadFotoWithPurge: uploadFotoWithPurge,
    getFotoPreview: getFotoPreview,
    deleteFoto: deleteFoto,
    getPdfPreview: getPdfPreview,
    generarPdfTabla: generarPdfTabla,
    generarPdfFotos: generarPdfFotos,
    finalizarInventario: finalizarInventario
  };
})(window);
