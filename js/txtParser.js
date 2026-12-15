/**
 * LECTOR Y FILTRO DE ARCHIVOS TXT DE INVENTARIO (JD EDWARDS)
 * - Detecta automáticamente codificación UTF-8 o Windows-1252 (evita caracteres dañados en Ñ, tildes, etc.).
 * - Limpia comillas escapadas de pulgadas (ej. "HIERRO 1/2""" -> HIERRO 1/2").
 * - Convierte decimales con coma (ej. 1143,30 -> 1143.3).
 * - Descarta todas las familias de los 90s (90 a 99: Activos fijos, equipos, mtto, repuestos).
 * - Detecta automáticamente las etapas presentes en el archivo (E1, E2, E3, etc.).
 */
(function (global) {
  'use strict';

  function decodeTxtBuffer(arrayBuffer) {
    try {
      const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
      return utf8Decoder.decode(arrayBuffer);
    } catch (e) {
      const win1252Decoder = new TextDecoder('windows-1252');
      return win1252Decoder.decode(arrayBuffer);
    }
  }

  function cleanTsvField(raw) {
    if (raw === null || raw === undefined) return '';
    let str = String(raw).replace(/\u00A0/g, ' ').trim();
    if (str.length >= 2 && str.startsWith('"') && str.endsWith('"')) {
      str = str.slice(1, -1).replace(/""/g, '"').trim();
    }
    return str;
  }

  function parseLatinNumber(raw) {
    const clean = cleanTsvField(raw);
    if (!clean || clean === ',' || clean === '0,') return 0;
    // Si tiene puntos de miles y coma decimal (ej. 1.234,56) o solo coma decimal (1143,30)
    let normalized = clean;
    if (normalized.indexOf(',') >= 0) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    }
    if (normalized.startsWith('.')) {
      normalized = '0' + normalized;
    } else if (normalized.startsWith('-.')) {
      normalized = '-0.' + normalized.slice(2);
    }
    const num = parseFloat(normalized);
    return isNaN(num) ? 0 : num;
  }

  function extractEtapa(descUnidadNeg) {
    const clean = cleanTsvField(descUnidadNeg);
    if (!clean) return 'General';
    // Busca patrón E1, E2, E3... al final o como palabra separada
    const match = clean.match(/\b(E\d+)\s*$/i) || clean.match(/\b(E\d+)\b/i);
    if (match) {
      return match[1].toUpperCase();
    }
    return 'General';
  }

  function extractBaseProjectName(descUnidadNeg) {
    const clean = cleanTsvField(descUnidadNeg);
    if (!clean) return '';
    return clean.replace(/\s+\bE\d+\s*$/i, '').trim();
  }

  function isFamilia90s(familiaCod) {
    const clean = cleanTsvField(familiaCod);
    if (!clean) return false;
    const num = parseInt(clean, 10);
    if (!isNaN(num) && num >= 90 && num <= 99) return true;
    return /^9\d$/.test(clean);
  }

  function parseInventoryTxt(rawText) {
    const lines = String(rawText || '').split(/\r?\n/);
    const items = [];
    let discarded90s = 0;
    const etapasSet = new Set();
    const familiasMap = new Map();
    let proyectoSugerido = '';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line || !line.trim()) continue;

      const cols = line.split('\t');
      if (cols.length < 13) continue;

      const uniNegocio = cleanTsvField(cols[0]);
      const descUnidadNeg = cleanTsvField(cols[1]);
      const codigo = cleanTsvField(cols[2]);
      const descripcion = cleanTsvField(cols[3]);

      // Ignorar encabezados o líneas de paginación/fecha del reporte
      if (!uniNegocio || uniNegocio.toLowerCase() === 'uni negocio') continue;
      if (!descUnidadNeg && !codigo && !descripcion) continue;

      const familiaCod = cleanTsvField(cols[11]);
      const familiaDesc = cleanTsvField(cols[12]);

      // Descartar familias 90s (90, 91, 92, 93...)
      if (isFamilia90s(familiaCod)) {
        discarded90s++;
        continue;
      }

      const un = cleanTsvField(cols[4]);
      const disponible = parseLatinNumber(cols[5]);
      const etapa = extractEtapa(descUnidadNeg);

      if (!proyectoSugerido && descUnidadNeg) {
        proyectoSugerido = extractBaseProjectName(descUnidadNeg);
      }

      etapasSet.add(etapa);
      if (familiaCod) {
        const famLabel = familiaDesc ? (familiaCod + ' - ' + familiaDesc) : familiaCod;
        familiasMap.set(familiaCod, famLabel);
      }

      items.push({
        filaIdx: items.length + 1,
        etapa: etapa,
        uniNegocio: uniNegocio,
        descUnidadNeg: descUnidadNeg,
        codigo: codigo,
        descripcion: descripcion,
        un: un,
        disponible: disponible,
        familiaCod: familiaCod,
        familiaDesc: familiaDesc,
        conforme: false,
        noContable: false,
        estadoItem: 'PENDIENTE',
        cantidad: '',
        diferencia: '',
        observacion: '',
        fotosCount: 0,
        esExtra: false
      });
    }

    const etapasDetectadas = Array.from(etapasSet).sort();
    const familiasDetectadas = Array.from(familiasMap.entries())
      .sort(function (a, b) { return a[0].localeCompare(b[0]); })
      .map(function (entry) { return { cod: entry[0], label: entry[1] }; });

    return {
      items: items,
      totalValid: items.length,
      discarded90s: discarded90s,
      etapasDetectadas: etapasDetectadas,
      familiasDetectadas: familiasDetectadas,
      proyectoSugerido: proyectoSugerido
    };
  }

  async function readAndParseTxtFile(file) {
    const buffer = await file.arrayBuffer();
    const decodedText = decodeTxtBuffer(buffer);
    const parsed = parseInventoryTxt(decodedText);
    return {
      rawText: decodedText,
      parsed: parsed
    };
  }

  // Exportar tanto para navegador como para Node (pruebas automatizadas)
  const exported = {
    decodeTxtBuffer: decodeTxtBuffer,
    cleanTsvField: cleanTsvField,
    parseLatinNumber: parseLatinNumber,
    extractEtapa: extractEtapa,
    isFamilia90s: isFamilia90s,
    parseInventoryTxt: parseInventoryTxt,
    readAndParseTxtFile: readAndParseTxtFile
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.TxtParser = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
