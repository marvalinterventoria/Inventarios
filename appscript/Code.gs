/**
 * BACKEND GOOGLE APPS SCRIPT - SISTEMA DE INVENTARIOS DE OBRA
 *
 * Arquitectura escalable:
 * - El Google Sheet principal (Maestra) solo guarda el catálogo de "Proyectos" y el índice de "Inventarios" (1 fila por inventario).
 * - Por cada inventario nuevo se crea automáticamente un Google Sheet independiente dentro de su carpeta
 *   en Drive (Proyecto / Año / N. Mes), evitando que el archivo maestro se llene o se vuelva lento.
 * - Dentro de esa misma carpeta del mes se guardan: el archivo TXT, el Google Sheet del inventario,
 *   la subcarpeta "Registro Fotografico" y el informe PDF final.
 */

const CONFIG = {
  // Opcional: ID del Google Sheet Maestro si el script no está vinculado directamente a la hoja.
  SPREADSHEET_ID: '',
  // Opcional: ID de carpeta raíz en Drive. Si está vacío, usa la carpeta donde está guardado el Google Sheet Maestro.
  ROOT_FOLDER_ID: '',
  MASTER_SHEETS: {
    PROYECTOS: 'Proyectos',
    INVENTARIOS: 'Inventarios'
  },
  INV_SHEETS: {
    DETALLE: 'Detalle_Inventario',
    FOTOS: 'Registro_Fotografico'
  }
};

const MESES_NOMBRES = [
  '1. Enero',
  '2. Febrero',
  '3. Marzo',
  '4. Abril',
  '5. Mayo',
  '6. Junio',
  '7. Julio',
  '8. Agosto',
  '9. Septiembre',
  '10. Octubre',
  '11. Noviembre',
  '12. Diciembre'
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📦 App Inventarios')
    .addItem('Inicializar / Verificar Hoja Maestra', 'initMasterSheets')
    .addToUi();
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'getInitData';
    let result;

    if (action === 'ping') {
      initMasterSheets();
      result = { ok: true, message: 'API Apps Script conectada correctamente', timestamp: new Date().toISOString() };
    } else if (action === 'getInitData') {
      result = getInitData_();
    } else if (action === 'getInventario') {
      result = getInventario_(e.parameter.idInventario);
    } else {
      result = { ok: false, error: 'Acción GET no reconocida: ' + action };
    }

    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    const action = payload.action || '';
    let result;

    switch (action) {
      case 'ping':
        initMasterSheets();
        result = { ok: true, message: 'API conectada correctamente' };
        break;
      case 'getInitData':
        result = getInitData_();
        break;
      case 'saveProyecto':
        result = saveProyecto_(payload);
        break;
      case 'createInventario':
        result = createInventario_(payload);
        break;
      case 'getInventario':
        result = getInventario_(payload.idInventario);
        break;
      case 'saveAvance':
        result = saveAvance_(payload);
        break;
      case 'uploadFoto':
        result = uploadFoto_(payload);
        break;
      case 'generarPdf':
        result = generarPdf_(payload);
        break;
      default:
        result = { ok: false, error: 'Acción POST no reconocida: ' + action };
    }

    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err), stack: err.stack || '' });
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getMasterSpreadsheet_() {
  if (CONFIG.SPREADSHEET_ID && CONFIG.SPREADSHEET_ID.trim() !== '') {
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID.trim());
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('No se encontró la Hoja Maestra. Vincula este script a tu Google Sheet o configura CONFIG.SPREADSHEET_ID.');
  }
  return ss;
}

/**
 * Inicializa únicamente las 2 pestañas ligeras en el Google Sheet Maestro
 */
function initMasterSheets() {
  const ss = getMasterSpreadsheet_();

  ensureSheet_(ss, CONFIG.MASTER_SHEETS.PROYECTOS, [
    'ID_Proyecto',
    'Nombre_Proyecto',
    'Etapas',
    'Observaciones',
    'Carpeta_Proyecto_ID',
    'Carpeta_Proyecto_Url',
    'Fecha_Registro'
  ]);

  ensureSheet_(ss, CONFIG.MASTER_SHEETS.INVENTARIOS, [
    'ID_Inventario',
    'ID_Proyecto',
    'Nombre_Proyecto',
    'Fecha_Inventario',
    'Responsable',
    'Estado',
    'Archivo_TXT_Nombre',
    'Total_Items',
    'Items_Revisados',
    'Items_Con_Diferencia',
    'Items_No_Contables',
    'Spreadsheet_Inv_ID',
    'Spreadsheet_Inv_Url',
    'Carpeta_Mes_ID',
    'Carpeta_Mes_Url',
    'Carpeta_Fotos_ID',
    'Carpeta_Fotos_Url',
    'Archivo_TXT_Url',
    'PDF_Url',
    'Fecha_Creacion',
    'Ultima_Actualizacion'
  ]);

  return true;
}

/**
 * Crea un Google Sheet individual exclusivo para un inventario y lo mueve a la carpeta del mes en Drive
 */
function createDedicatedInventorySpreadsheet_(mesFolder, nombreProyecto, fechaInventario) {
  const fechaBonita = formatDateDdMmYyyy_(fechaInventario).replace(/\//g, '-');
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HHmm');
  const ssName = 'Inventario_' + nombreProyecto + '_' + fechaBonita + '_' + stamp;

  const invSs = SpreadsheetApp.create(ssName);
  const invFile = DriveApp.getFileById(invSs.getId());
  invFile.moveTo(mesFolder);

  const detHeaders = [
    'Fila_Idx',
    'Etapa',
    'Uni_Negocio',
    'Desc_Unidad_Neg',
    'Codigo',
    'Descripcion',
    'UN',
    'Disponible',
    'Familia_Cod',
    'Familia_Desc',
    'Conforme',
    'No_Contable',
    'Estado_Item',
    'Cantidad',
    'Diferencia',
    'Observacion',
    'Fotos_Count',
    'Es_Extra',
    'Actualizado_Por',
    'Fecha_Actualizacion'
  ];

  const fotosHeaders = [
    'ID_Foto',
    'Etapa',
    'Codigo_Item',
    'Descripcion_Foto',
    'Nombre_Archivo',
    'Drive_File_ID',
    'Drive_File_Url',
    'Responsable',
    'Fecha_Hora'
  ];

  // Reutilizar la primera hoja por defecto para Detalle_Inventario
  const firstSheet = invSs.getSheets()[0];
  firstSheet.setName(CONFIG.INV_SHEETS.DETALLE);
  firstSheet.getRange(1, 1, 1, detHeaders.length).setValues([detHeaders]);
  firstSheet.getRange(1, 1, 1, detHeaders.length).setFontWeight('bold').setBackground('#e8eef5');
  firstSheet.setFrozenRows(1);

  ensureSheet_(invSs, CONFIG.INV_SHEETS.FOTOS, fotosHeaders);

  return {
    spreadsheet: invSs,
    id: invSs.getId(),
    url: invSs.getUrl()
  };
}

function ensureSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#e8eef5');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getBaseFolder_() {
  if (CONFIG.ROOT_FOLDER_ID && CONFIG.ROOT_FOLDER_ID.trim() !== '') {
    return DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID.trim());
  }
  const ss = getMasterSpreadsheet_();
  const file = DriveApp.getFileById(ss.getId());
  const parents = file.getParents();
  if (parents.hasNext()) {
    return parents.next();
  }
  return DriveApp.getRootFolder();
}

function getOrCreateSubfolder_(parentFolder, folderName) {
  const cleanName = String(folderName || '').trim();
  if (!cleanName) {
    throw new Error('Nombre de carpeta inválido.');
  }
  const targetLower = cleanName.toLowerCase();
  const folders = parentFolder.getFolders();
  while (folders.hasNext()) {
    const f = folders.next();
    if (!f.isTrashed() && f.getName().trim().toLowerCase() === targetLower) {
      return f;
    }
  }
  return parentFolder.createFolder(cleanName);
}

function ensureInventoryFolders_(nombreProyecto, fechaStr) {
  const parts = String(fechaStr || '').split('-');
  if (parts.length < 2) {
    throw new Error('Formato de fecha inválido. Se esperaba YYYY-MM-DD y se recibió: ' + fechaStr);
  }
  const anio = parts[0].trim();
  const mesIndex = parseInt(parts[1], 10) - 1;
  if (isNaN(mesIndex) || mesIndex < 0 || mesIndex > 11) {
    throw new Error('Mes inválido en la fecha: ' + fechaStr);
  }
  const mesNombre = MESES_NOMBRES[mesIndex];

  const baseFolder = getBaseFolder_();
  const proyectoFolder = getOrCreateSubfolder_(baseFolder, nombreProyecto);
  const anioFolder = getOrCreateSubfolder_(proyectoFolder, anio);
  const mesFolder = getOrCreateSubfolder_(anioFolder, mesNombre);
  const fotosFolder = getOrCreateSubfolder_(mesFolder, 'Registro Fotografico');

  return {
    proyectoFolder: proyectoFolder,
    anioFolder: anioFolder,
    mesFolder: mesFolder,
    fotosFolder: fotosFolder,
    rutaTexto: nombreProyecto + ' / ' + anio + ' / ' + mesNombre
  };
}

/**
 * Busca la fila de un inventario en la Hoja Maestra
 */
function findInventoryHeaderRow_(idInventario) {
  const masterSs = getMasterSpreadsheet_();
  const invSheet = masterSs.getSheetByName(CONFIG.MASTER_SHEETS.INVENTARIOS);
  const iValues = invSheet.getDataRange().getValues();

  for (let i = 1; i < iValues.length; i++) {
    const r = iValues[i];
    if (String(r[0]) === String(idInventario)) {
      return {
        sheet: invSheet,
        rowNumber: i + 1,
        header: parseHeaderRow_(r)
      };
    }
  }
  return null;
}

function parseHeaderRow_(r) {
  return {
    idInventario: String(r[0]),
    idProyecto: String(r[1]),
    nombreProyecto: String(r[2]),
    fechaInventario: formatDateIso_(r[3]),
    responsable: String(r[4] || ''),
    estado: String(r[5] || 'En Proceso'),
    archivoTxtNombre: String(r[6] || ''),
    totalItems: Number(r[7] || 0),
    itemsRevisados: Number(r[8] || 0),
    itemsConDiferencia: Number(r[9] || 0),
    itemsNoContables: Number(r[10] || 0),
    spreadsheetInvId: String(r[11] || ''),
    spreadsheetInvUrl: String(r[12] || ''),
    carpetaMesId: String(r[13] || ''),
    carpetaMesUrl: String(r[14] || ''),
    carpetaFotosId: String(r[15] || ''),
    carpetaFotosUrl: String(r[16] || ''),
    archivoTxtUrl: String(r[17] || ''),
    pdfUrl: String(r[18] || ''),
    fechaCreacion: r[19] ? String(r[19]) : '',
    ultimaActualizacion: r[20] ? String(r[20]) : ''
  };
}

function getInitData_() {
  initMasterSheets();
  const ss = getMasterSpreadsheet_();

  const proyectosSheet = ss.getSheetByName(CONFIG.MASTER_SHEETS.PROYECTOS);
  const pValues = proyectosSheet.getDataRange().getValues();
  const proyectos = [];
  for (let i = 1; i < pValues.length; i++) {
    const row = pValues[i];
    if (!row[0]) continue;
    proyectos.push({
      idProyecto: String(row[0]),
      nombre: String(row[1]),
      etapas: String(row[2] || '')
        .split(',')
        .map(function (s) { return s.trim(); })
        .filter(Boolean),
      observaciones: String(row[3] || ''),
      carpetaId: String(row[4] || ''),
      carpetaUrl: String(row[5] || ''),
      fechaRegistro: row[6] ? String(row[6]) : ''
    });
  }

  const invSheet = ss.getSheetByName(CONFIG.MASTER_SHEETS.INVENTARIOS);
  const iValues = invSheet.getDataRange().getValues();
  const inventarios = [];
  for (let j = 1; j < iValues.length; j++) {
    const r = iValues[j];
    if (!r[0]) continue;
    inventarios.push(parseHeaderRow_(r));
  }

  inventarios.reverse();

  return {
    ok: true,
    proyectos: proyectos,
    inventarios: inventarios
  };
}

function formatDateIso_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val).replace(/^'/, '').substring(0, 10);
}

/**
 * Convierte YYYY-MM-DD a DD/MM/AAAA
 */
function formatDateDdMmYyyy_(fechaIso) {
  const clean = formatDateIso_(fechaIso);
  const parts = clean.split('-');
  if (parts.length === 3) {
    return parts[2] + '/' + parts[1] + '/' + parts[0];
  }
  return clean;
}

function nowFormatted_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
}

function saveProyecto_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    initMasterSheets();
    const ss = getMasterSpreadsheet_();
    const sheet = ss.getSheetByName(CONFIG.MASTER_SHEETS.PROYECTOS);

    const nombre = String(payload.nombre || '').trim();
    if (!nombre) throw new Error('El nombre del proyecto es obligatorio.');

    let etapasArr = Array.isArray(payload.etapas)
      ? payload.etapas
      : String(payload.etapas || 'E1').split(',');
    etapasArr = etapasArr
      .map(function (e) { return String(e).trim().toUpperCase(); })
      .filter(Boolean);
    if (etapasArr.length === 0) etapasArr = ['E1'];

    const etapasStr = etapasArr.join(', ');
    const observaciones = String(payload.observaciones || '').trim();

    const baseFolder = getBaseFolder_();
    const proyFolder = getOrCreateSubfolder_(baseFolder, nombre);

    const idProyecto = payload.idProyecto ? String(payload.idProyecto) : ('PROY-' + Date.now());
    const fechaReg = nowFormatted_();

    const data = sheet.getDataRange().getValues();
    let updatedRow = -1;
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === idProyecto || String(data[i][1]).trim().toLowerCase() === nombre.toLowerCase()) {
        updatedRow = i + 1;
        break;
      }
    }

    const finalId = updatedRow > 0 ? String(data[updatedRow - 1][0]) : idProyecto;
    const rowValues = [
      finalId,
      nombre,
      etapasStr,
      observaciones,
      proyFolder.getId(),
      proyFolder.getUrl(),
      updatedRow > 0 ? data[updatedRow - 1][6] : fechaReg
    ];

    if (updatedRow > 0) {
      sheet.getRange(updatedRow, 1, 1, rowValues.length).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
    }

    return {
      ok: true,
      proyecto: {
        idProyecto: finalId,
        nombre: nombre,
        etapas: etapasArr,
        observaciones: observaciones,
        carpetaId: proyFolder.getId(),
        carpetaUrl: proyFolder.getUrl(),
        fechaRegistro: fechaReg
      }
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Crea carpetas en Drive, guarda el TXT, crea un Google Sheet exclusivo para este inventario
 * dentro de la carpeta del mes y registra la referencia en la Hoja Maestra.
 */
function createInventario_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    initMasterSheets();
    const masterSs = getMasterSpreadsheet_();
    const invMasterSheet = masterSs.getSheetByName(CONFIG.MASTER_SHEETS.INVENTARIOS);

    const idProyecto = String(payload.idProyecto || '').trim();
    const nombreProyecto = String(payload.nombreProyecto || '').trim();
    const fechaInventario = String(payload.fechaInventario || '').trim();
    const responsable = String(payload.responsable || '').trim();
    const txtFileName = String(payload.txtFileName || 'inventario.txt').trim();
    const txtRawContent = String(payload.txtRawContent || '');
    const items = Array.isArray(payload.items) ? payload.items : [];

    if (!nombreProyecto) throw new Error('Debe seleccionar un proyecto.');
    if (!fechaInventario) throw new Error('Debe indicar la fecha del inventario.');
    if (!responsable) throw new Error('Debe ingresar el nombre del responsable.');
    if (items.length === 0) throw new Error('El archivo TXT no contiene ítems válidos para inventariar.');

    // 1. Crear jerarquía Proyecto / Año / N. Mes / Registro Fotografico
    const folders = ensureInventoryFolders_(nombreProyecto, fechaInventario);

    // 2. Guardar archivo TXT original en la carpeta del mes
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
    const txtFile = folders.mesFolder.createFile(stamp + '_' + txtFileName, txtRawContent, MimeType.PLAIN_TEXT);

    // 3. Crear Google Sheet exclusivo para este inventario dentro de la carpeta del mes
    const dedicated = createDedicatedInventorySpreadsheet_(folders.mesFolder, nombreProyecto, fechaInventario);
    const detSheet = dedicated.spreadsheet.getSheetByName(CONFIG.INV_SHEETS.DETALLE);

    const now = nowFormatted_();
    const detailRows = items.map(function (item, index) {
      return [
        index + 1,
        String(item.etapa || ''),
        String(item.uniNegocio || ''),
        String(item.descUnidadNeg || ''),
        String(item.codigo || ''),
        String(item.descripcion || ''),
        String(item.un || ''),
        Number(item.disponible || 0),
        String(item.familiaCod || ''),
        String(item.familiaDesc || ''),
        false,
        false,
        'PENDIENTE',
        '',
        '',
        '',
        0,
        Boolean(item.esExtra),
        responsable,
        now
      ];
    });

    detSheet.getRange(2, 1, detailRows.length, detailRows[0].length).setValues(detailRows);

    // 4. Registrar 1 sola fila índice en la Hoja Maestra
    const idInventario = 'INV-' + Date.now();
    invMasterSheet.appendRow([
      idInventario,
      idProyecto,
      nombreProyecto,
      "'" + fechaInventario,
      responsable,
      'En Proceso',
      txtFileName,
      items.length,
      0,
      0,
      0,
      dedicated.id,
      dedicated.url,
      folders.mesFolder.getId(),
      folders.mesFolder.getUrl(),
      folders.fotosFolder.getId(),
      folders.fotosFolder.getUrl(),
      txtFile.getUrl(),
      '',
      now,
      now
    ]);

    return {
      ok: true,
      idInventario: idInventario,
      rutaDrive: folders.rutaTexto,
      spreadsheetInvUrl: dedicated.url,
      carpetaMesUrl: folders.mesFolder.getUrl(),
      carpetaFotosUrl: folders.fotosFolder.getUrl(),
      archivoTxtUrl: txtFile.getUrl()
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Abre el Google Sheet individual del inventario solicitado y devuelve ítems + fotos
 */
function getInventario_(idInventario) {
  initMasterSheets();
  const targetId = String(idInventario || '').trim();
  if (!targetId) throw new Error('Se requiere idInventario.');

  const found = findInventoryHeaderRow_(targetId);
  if (!found) {
    throw new Error('No se encontró el inventario con ID: ' + targetId);
  }
  const header = found.header;
  if (!header.spreadsheetInvId) {
    throw new Error('Este inventario no tiene un Google Sheet asociado.');
  }

  const invSs = SpreadsheetApp.openById(header.spreadsheetInvId);
  const detSheet = invSs.getSheetByName(CONFIG.INV_SHEETS.DETALLE);
  const fotosSheet = invSs.getSheetByName(CONFIG.INV_SHEETS.FOTOS);

  const dValues = detSheet.getDataRange().getValues();
  const items = [];
  for (let j = 1; j < dValues.length; j++) {
    const row = dValues[j];
    if (!row[0] && !row[4] && !row[5]) continue;
    const rawCant = row[13];
    const hasCant = rawCant !== '' && rawCant !== null && rawCant !== undefined;
    items.push({
      filaIdx: Number(row[0] || items.length + 1),
      etapa: String(row[1] || ''),
      uniNegocio: String(row[2] || ''),
      descUnidadNeg: String(row[3] || ''),
      codigo: String(row[4] || ''),
      descripcion: String(row[5] || ''),
      un: String(row[6] || ''),
      disponible: Number(row[7] || 0),
      familiaCod: String(row[8] || ''),
      familiaDesc: String(row[9] || ''),
      conforme: row[10] === true || String(row[10]).toUpperCase() === 'TRUE',
      noContable: row[11] === true || String(row[11]).toUpperCase() === 'TRUE',
      estadoItem: String(row[12] || 'PENDIENTE'),
      cantidad: hasCant ? Number(rawCant) : '',
      diferencia: (row[14] !== '' && row[14] !== null) ? Number(row[14]) : '',
      observacion: String(row[15] || ''),
      fotosCount: Number(row[16] || 0),
      esExtra: row[17] === true || String(row[17]).toUpperCase() === 'TRUE'
    });
  }

  const fValues = fotosSheet ? fotosSheet.getDataRange().getValues() : [];
  const fotos = [];
  for (let k = 1; k < fValues.length; k++) {
    const fr = fValues[k];
    if (!fr[0]) continue;
    fotos.push({
      idFoto: String(fr[0]),
      idInventario: targetId,
      nombreProyecto: header.nombreProyecto,
      etapa: String(fr[1] || ''),
      codigoItem: String(fr[2] || ''),
      descripcionFoto: String(fr[3] || ''),
      nombreArchivo: String(fr[4] || ''),
      driveFileId: String(fr[5] || ''),
      driveFileUrl: String(fr[6] || ''),
      responsable: String(fr[7] || ''),
      fechaHora: String(fr[8] || '')
    });
  }

  return {
    ok: true,
    inventario: header,
    items: items,
    fotos: fotos
  };
}

/**
 * Guarda el avance en el Google Sheet exclusivo de ese inventario y actualiza contadores en la Hoja Maestra
 */
function saveAvance_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    initMasterSheets();
    const targetId = String(payload.idInventario || '').trim();
    if (!targetId) throw new Error('Falta idInventario para guardar avance.');

    const responsable = String(payload.responsable || '').trim();
    const items = Array.isArray(payload.items) ? payload.items : [];
    if (items.length === 0) throw new Error('No se recibieron ítems para actualizar.');

    const found = findInventoryHeaderRow_(targetId);
    if (!found || !found.header.spreadsheetInvId) {
      throw new Error('No se encontró el Google Sheet del inventario.');
    }

    const invSs = SpreadsheetApp.openById(found.header.spreadsheetInvId);
    const detSheet = invSs.getSheetByName(CONFIG.INV_SHEETS.DETALLE);
    const now = nowFormatted_();

    let revisados = 0;
    let conDiferencia = 0;
    let noContables = 0;

    const allBuiltRows = items.map(function (item, idx) {
      const filaIdx = Number(item.filaIdx || idx + 1);
      const disp = Number(item.disponible || 0);
      const conforme = Boolean(item.conforme);
      const noContable = Boolean(item.noContable);
      let estadoItem = 'PENDIENTE';
      let cantVal = '';
      let difVal = '';

      if (noContable) {
        estadoItem = 'NO_CONTABLE';
        cantVal = '';
        difVal = '';
        noContables++;
        revisados++;
      } else if (conforme) {
        cantVal = disp;
        difVal = 0;
        estadoItem = 'CONFORME';
        revisados++;
      } else if (item.cantidad !== '' && item.cantidad !== null && item.cantidad !== undefined && !isNaN(Number(item.cantidad))) {
        cantVal = Number(item.cantidad);
        difVal = Math.round((cantVal - disp) * 1000) / 1000;
        estadoItem = (difVal === 0) ? 'CONFORME' : 'DIFERENCIA';
        revisados++;
        if (estadoItem === 'DIFERENCIA') conDiferencia++;
      }

      return [
        filaIdx,
        String(item.etapa || ''),
        String(item.uniNegocio || ''),
        String(item.descUnidadNeg || ''),
        String(item.codigo || ''),
        String(item.descripcion || ''),
        String(item.un || ''),
        disp,
        String(item.familiaCod || ''),
        String(item.familiaDesc || ''),
        conforme,
        noContable,
        estadoItem,
        cantVal,
        difVal,
        String(item.observacion || ''),
        Number(item.fotosCount || 0),
        Boolean(item.esExtra),
        responsable,
        now
      ];
    });

    // Limpiar filas anteriores si hubiera menos y escribir todo el bloque de golpe
    const lastRow = detSheet.getLastRow();
    if (lastRow > 1) {
      detSheet.getRange(2, 1, lastRow - 1, allBuiltRows[0].length).clearContent();
    }
    detSheet.getRange(2, 1, allBuiltRows.length, allBuiltRows[0].length).setValues(allBuiltRows);

    // Actualizar resumen en la Hoja Maestra
    if (responsable) found.sheet.getRange(found.rowNumber, 5).setValue(responsable);
    found.sheet.getRange(found.rowNumber, 8, 1, 4).setValues([[allBuiltRows.length, revisados, conDiferencia, noContables]]);
    found.sheet.getRange(found.rowNumber, 21).setValue(now);

    return {
      ok: true,
      totalItems: allBuiltRows.length,
      itemsRevisados: revisados,
      itemsConDiferencia: conDiferencia,
      itemsNoContables: noContables,
      ultimaActualizacion: now
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Guarda una foto en Drive (Registro Fotografico) y la registra en el Google Sheet propio del inventario
 */
function uploadFoto_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    initMasterSheets();
    const idInventario = String(payload.idInventario || '').trim();
    if (!idInventario) throw new Error('Falta idInventario para subir foto.');

    const base64Data = String(payload.base64Data || '');
    if (!base64Data) throw new Error('No se recibió contenido de imagen.');

    const found = findInventoryHeaderRow_(idInventario);
    if (!found) throw new Error('Inventario no encontrado.');
    const header = found.header;

    let fotosFolder;
    if (header.carpetaFotosId) {
      fotosFolder = DriveApp.getFolderById(header.carpetaFotosId);
    } else {
      const ensured = ensureInventoryFolders_(header.nombreProyecto, header.fechaInventario);
      fotosFolder = ensured.fotosFolder;
    }

    const mimeType = String(payload.mimeType || 'image/jpeg');
    const cleanBase64 = base64Data.indexOf(',') >= 0 ? base64Data.split(',')[1] : base64Data;
    const bytes = Utilities.base64Decode(cleanBase64);

    const etapa = String(payload.etapa || '').trim();
    const codigoItem = String(payload.codigoItem || '').trim();
    const descripcionFoto = String(payload.descripcionFoto || '').trim();
    const responsable = String(payload.responsable || '').trim();

    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
    const ext = mimeType.indexOf('png') >= 0 ? '.png' : '.jpg';
    const prefixParts = [];
    if (etapa) prefixParts.push(etapa);
    if (codigoItem) prefixParts.push(codigoItem);
    if (!codigoItem) prefixParts.push('GENERAL');
    const safeDesc = descripcionFoto
      ? '_' + descripcionFoto.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]/g, '_').substring(0, 30)
      : '';
    const finalFileName = prefixParts.join('_') + safeDesc + '_' + stamp + ext;

    const blob = Utilities.newBlob(bytes, mimeType, finalFileName);
    const driveFile = fotosFolder.createFile(blob);

    const idFoto = 'FOTO-' + Date.now();
    const fechaHora = nowFormatted_();

    const invSs = SpreadsheetApp.openById(header.spreadsheetInvId);
    const fotosSheet = ensureSheet_(invSs, CONFIG.INV_SHEETS.FOTOS, [
      'ID_Foto', 'Etapa', 'Codigo_Item', 'Descripcion_Foto', 'Nombre_Archivo', 'Drive_File_ID', 'Drive_File_Url', 'Responsable', 'Fecha_Hora'
    ]);
    const detSheet = invSs.getSheetByName(CONFIG.INV_SHEETS.DETALLE);

    fotosSheet.appendRow([
      idFoto,
      etapa,
      codigoItem,
      descripcionFoto,
      finalFileName,
      driveFile.getId(),
      driveFile.getUrl(),
      responsable,
      fechaHora
    ]);

    const filaIdx = payload.filaIdx ? Number(payload.filaIdx) : null;
    if (filaIdx || codigoItem) {
      const dValues = detSheet.getDataRange().getValues();
      for (let d = 1; d < dValues.length; d++) {
        const matchIdx = filaIdx && Number(dValues[d][0]) === filaIdx;
        const matchCod = !filaIdx && codigoItem && String(dValues[d][4]) === codigoItem && (!etapa || String(dValues[d][1]) === etapa);
        if (matchIdx || matchCod) {
          const currentCount = Number(dValues[d][16] || 0);
          detSheet.getRange(d + 1, 17).setValue(currentCount + 1);
          break;
        }
      }
    }

    return {
      ok: true,
      foto: {
        idFoto: idFoto,
        idInventario: idInventario,
        nombreProyecto: header.nombreProyecto,
        etapa: etapa,
        codigoItem: codigoItem,
        descripcionFoto: descripcionFoto,
        nombreArchivo: finalFileName,
        driveFileId: driveFile.getId(),
        driveFileUrl: driveFile.getUrl(),
        responsable: responsable,
        fechaHora: fechaHora
      }
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Genera el informe PDF final y lo guarda ÚNICAMENTE en la carpeta del mes en Google Drive
 */
function generarPdf_(payload) {
  if (Array.isArray(payload.items) && payload.items.length > 0) {
    saveAvance_(payload);
  }

  const data = getInventario_(payload.idInventario);
  const inv = data.inventario;
  const items = data.items;

  let mesFolder;
  if (inv.carpetaMesId) {
    mesFolder = DriveApp.getFolderById(inv.carpetaMesId);
  } else {
    const ensured = ensureInventoryFolders_(inv.nombreProyecto, inv.fechaInventario);
    mesFolder = ensured.mesFolder;
  }

  const html = buildPdfHtml_(inv, items);
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmm');
  const safeProy = inv.nombreProyecto.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ _-]/g, '').trim();
  const pdfFileName = 'Inventario_' + safeProy + '_' + inv.fechaInventario + '_' + stamp + '.pdf';

  const htmlBlob = Utilities.newBlob(html, MimeType.HTML, 'reporte.html');
  const pdfBlob = htmlBlob.getAs(MimeType.PDF).setName(pdfFileName);
  const pdfFile = mesFolder.createFile(pdfBlob);

  // Actualizar Estado y URL del PDF en la Hoja Maestra
  const found = findInventoryHeaderRow_(inv.idInventario);
  const now = nowFormatted_();
  if (found) {
    found.sheet.getRange(found.rowNumber, 6).setValue('Finalizado');
    found.sheet.getRange(found.rowNumber, 19).setValue(pdfFile.getUrl());
    found.sheet.getRange(found.rowNumber, 21).setValue(now);
  }

  return {
    ok: true,
    pdfFileName: pdfFileName,
    pdfUrl: pdfFile.getUrl(),
    carpetaMesUrl: mesFolder.getUrl(),
    estado: 'Finalizado'
  };
}

/**
 * Construye el HTML del PDF con el formato exacto solicitado:
 * - Título centrado: "Inventario"
 * - Encabezado: Proyecto | Etapas | Fecha de Inventario (DD/MM/AAAA)
 * - Resumen: sin "Pendientes" si todo el inventario fue diligenciado
 * - Tabla: Código | Descripción | UN | Disponible | Cantidad | Observación (sin Etapa ni Diferencia)
 * - Observación en diferencias: 1ra línea "# Faltante(s)" o "# Sobrante(s)", 2da línea comentario del usuario
 * - 4 firmas: solo línea y debajo Director de Obra, Residente Administrativo, Auxiliar Almacén, Interventoría
 */
function buildPdfHtml_(inv, items) {
  let totalConformes = 0;
  let totalDiferencias = 0;
  let totalNoContables = 0;
  let totalPendientes = 0;

  const etapasSet = {};
  items.forEach(function (it) {
    if (it.etapa) etapasSet[it.etapa] = true;
    if (it.noContable || it.estadoItem === 'NO_CONTABLE') totalNoContables++;
    else if (it.estadoItem === 'CONFORME') totalConformes++;
    else if (it.estadoItem === 'DIFERENCIA') totalDiferencias++;
    else totalPendientes++;
  });
  const etapasList = Object.keys(etapasSet).sort();

  const summaryParts = [
    'Total ítems: <strong>' + items.length + '</strong>',
    'Conformes: <strong>' + totalConformes + '</strong>',
    'Con diferencia: <strong>' + totalDiferencias + '</strong>'
  ];
  if (totalNoContables > 0) {
    summaryParts.push('No contables: <strong>' + totalNoContables + '</strong>');
  }
  if (totalPendientes > 0) {
    summaryParts.push('Pendientes: <strong>' + totalPendientes + '</strong>');
  }

  const rowsHtml = items.map(function (it) {
    let cantMostrar = '';
    let obsHtml = '';
    let rowStyle = '';
    const userComment = String(it.observacion || '').trim();

    if (it.noContable || it.estadoItem === 'NO_CONTABLE') {
      cantMostrar = 'No contable';
      rowStyle = 'background-color:#f3f4f6;';
      obsHtml = '<strong>No contable</strong>' + (userComment ? '<br>' + escapeHtml_(userComment) : '');
    } else if (it.conforme) {
      cantMostrar = formatNumPdf_(it.disponible);
      obsHtml = escapeHtml_(userComment);
    } else if (it.cantidad !== '' && it.cantidad !== null && it.cantidad !== undefined) {
      cantMostrar = formatNumPdf_(it.cantidad);
      const d = (it.diferencia !== '' && it.diferencia !== null && it.diferencia !== undefined)
        ? Number(it.diferencia)
        : (Number(it.cantidad) - Number(it.disponible || 0));

      if (!isNaN(d) && d !== 0) {
        rowStyle = 'background-color:#fff4f4;';
        const diffLine = d < 0
          ? (formatNumPdf_(Math.abs(d)) + ' Faltante(s)')
          : (formatNumPdf_(d) + ' Sobrante(s)');
        obsHtml = '<strong>' + escapeHtml_(diffLine) + '</strong>' +
          (userComment ? '<br>' + escapeHtml_(userComment) : '');
      } else {
        obsHtml = escapeHtml_(userComment);
      }
    } else {
      cantMostrar = 'Sin contar';
      obsHtml = escapeHtml_(userComment);
    }

    return '<tr style="' + rowStyle + '">' +
      '<td class="mono">' + escapeHtml_(it.codigo) + '</td>' +
      '<td>' + escapeHtml_(it.descripcion) + '</td>' +
      '<td class="center">' + escapeHtml_(it.un) + '</td>' +
      '<td class="num">' + formatNumPdf_(it.disponible) + '</td>' +
      '<td class="num bold">' + escapeHtml_(cantMostrar) + '</td>' +
      '<td>' + obsHtml + '</td>' +
      '</tr>';
  }).join('');

  const fechaFormateada = formatDateDdMmYyyy_(inv.fechaInventario);

  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' +
    '@page { size: letter landscape; margin: 12mm; }' +
    'body { font-family: Arial, Helvetica, sans-serif; font-size: 9pt; color: #1f2937; margin: 0; }' +
    'h1 { font-size: 16pt; text-align: center; margin: 0 0 10px 0; color: #111827; }' +
    '.meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 9pt; }' +
    '.meta td { padding: 5px 8px; border: 1px solid #d1d5db; background: #f9fafb; }' +
    '.summary { margin-bottom: 10px; font-size: 8.8pt; }' +
    'table.items { width: 100%; border-collapse: collapse; font-size: 8.2pt; }' +
    'table.items th { background: #1e3a5f; color: #ffffff; padding: 5px 6px; border: 1px solid #1e3a5f; text-align: left; }' +
    'table.items td { padding: 4px 6px; border: 1px solid #d1d5db; vertical-align: top; }' +
    '.num { text-align: right; white-space: nowrap; }' +
    '.center { text-align: center; }' +
    '.mono { font-family: Consolas, monospace; font-size: 8pt; }' +
    '.bold { font-weight: bold; }' +
    '.firmas { width: 100%; margin-top: 38px; border-collapse: collapse; page-break-inside: avoid; }' +
    '.firmas td { width: 25%; text-align: center; padding: 36px 8px 0 8px; font-size: 8.8pt; vertical-align: bottom; }' +
    '.linea-firma { border-top: 1px solid #111827; width: 88%; margin: 0 auto; padding-top: 5px; font-weight: bold; }' +
    '</style></head><body>' +
    '<h1>Inventario</h1>' +
    '<table class="meta"><tr>' +
      '<td><strong>Proyecto:</strong> ' + escapeHtml_(inv.nombreProyecto) + '</td>' +
      '<td><strong>Etapas:</strong> ' + escapeHtml_(etapasList.join(', ') || 'General') + '</td>' +
      '<td><strong>Fecha de inventario:</strong> ' + escapeHtml_(fechaFormateada) + '</td>' +
    '</tr></table>' +
    '<div class="summary">' +
      '<strong>Resumen:</strong> ' + summaryParts.join(' &nbsp;|&nbsp; ') +
    '</div>' +
    '<table class="items"><thead><tr>' +
      '<th>Código</th>' +
      '<th>Descripción</th>' +
      '<th class="center">UN</th>' +
      '<th class="num">Disponible</th>' +
      '<th class="num">Cantidad</th>' +
      '<th>Observación</th>' +
    '</tr></thead><tbody>' +
      rowsHtml +
    '</tbody></table>' +
    '<table class="firmas"><tr>' +
      '<td><div class="linea-firma">Director de Obra</div></td>' +
      '<td><div class="linea-firma">Residente Administrativo</div></td>' +
      '<td><div class="linea-firma">Auxiliar Almacén</div></td>' +
      '<td><div class="linea-firma">Interventoría</div></td>' +
    '</tr></table>' +
    '</body></html>';
}

function formatNumPdf_(val) {
  const n = Number(val);
  if (isNaN(n)) return String(val || '');
  if (Math.floor(n) === n) return String(n);
  return n.toFixed(2).replace('.', ',');
}

function escapeHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
