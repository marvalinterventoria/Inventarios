/**
 * CONTROLADOR PRINCIPAL DE LA APLICACIÓN DE INVENTARIOS
 * Optimizado para conteo táctil en Móvil/Tablet y revisión tabular en Escritorio.
 */
(function () {
  'use strict';

  const state = {
    proyectos: [],
    inventarios: [],
    etapasFormProyecto: ['E1'],
    parsedTxtCache: null,
    activeInventario: null,
    activeItems: [],
    activeFotos: [],
    pendingPhotoFiles: [],
    hasUnsavedChanges: false
  };

  const els = {};

  document.addEventListener('DOMContentLoaded', initApp);

  async function initApp() {
    cacheDom();
    bindEvents();
    initDefaults();
    updateConnectionBadge();
    await refreshInitialData();
  }

  function cacheDom() {
    els.connectionBadge = document.getElementById('connectionBadge');
    els.globalResponsable = document.getElementById('globalResponsable');
    els.btnOpenConfig = document.getElementById('btnOpenConfig');
    els.statusBanner = document.getElementById('statusBanner');
    els.tabBtns = document.querySelectorAll('.tab-btn');
    els.tabConteoBtn = document.getElementById('tabConteoBtn');

    // Vista Home
    els.formNuevoInventario = document.getElementById('formNuevoInventario');
    els.selectProyecto = document.getElementById('selectProyecto');
    els.proyectoEtapasHint = document.getElementById('proyectoEtapasHint');
    els.inputFechaInv = document.getElementById('inputFechaInv');
    els.drivePathPreview = document.getElementById('drivePathPreview');
    els.inputTxtFile = document.getElementById('inputTxtFile');
    els.txtPreviewBox = document.getElementById('txtPreviewBox');
    els.txtPreviewList = document.getElementById('txtPreviewList');
    els.btnCrearInventario = document.getElementById('btnCrearInventario');
    els.btnIrCrearProyecto = document.getElementById('btnIrCrearProyecto');
    els.btnRefreshData = document.getElementById('btnRefreshData');
    els.listaInventariosContainer = document.getElementById('listaInventariosContainer');

    // Vista Proyectos
    els.formProyectoTitle = document.getElementById('formProyectoTitle');
    els.formProyecto = document.getElementById('formProyecto');
    els.editProyectoId = document.getElementById('editProyectoId');
    els.inputNombreProyecto = document.getElementById('inputNombreProyecto');
    els.etapasChipsContainer = document.getElementById('etapasChipsContainer');
    els.inputNuevaEtapa = document.getElementById('inputNuevaEtapa');
    els.btnAddEtapaManual = document.getElementById('btnAddEtapaManual');
    els.btnAddSiguienteEtapa = document.getElementById('btnAddSiguienteEtapa');
    els.inputObsProyecto = document.getElementById('inputObsProyecto');
    els.btnGuardarProyecto = document.getElementById('btnGuardarProyecto');
    els.btnCancelarEdicionProyecto = document.getElementById('btnCancelarEdicionProyecto');
    els.listaProyectosContainer = document.getElementById('listaProyectosContainer');

    // Vista Conteo (Escritorio + Barra Móvil)
    els.activeInvTitulo = document.getElementById('activeInvTitulo');
    els.activeInvMeta = document.getElementById('activeInvMeta');
    els.activeInvLinks = document.getElementById('activeInvLinks');
    els.btnGuardarAvance = document.getElementById('btnGuardarAvance');
    els.btnGuardarAvanceMobile = document.getElementById('btnGuardarAvanceMobile');
    els.btnAbrirFotosGeneral = document.getElementById('btnAbrirFotosGeneral');
    els.btnAbrirFotosMobile = document.getElementById('btnAbrirFotosMobile');
    els.fotosTotalBadge = document.getElementById('fotosTotalBadge');
    els.fotosTotalBadgeMobile = document.getElementById('fotosTotalBadgeMobile');
    els.btnAbrirItemExtra = document.getElementById('btnAbrirItemExtra');
    els.btnAbrirItemExtraMobile = document.getElementById('btnAbrirItemExtraMobile');
    els.btnGenerarPdfDrive = document.getElementById('btnGenerarPdfDrive');
    els.btnGenerarPdfMobile = document.getElementById('btnGenerarPdfMobile');
    els.progressStatsText = document.getElementById('progressStatsText');
    els.progressBarFill = document.getElementById('progressBarFill');

    // Filtros
    els.btnToggleFiltersMobile = document.getElementById('btnToggleFiltersMobile');
    els.filtersBodyWrap = document.getElementById('filtersBodyWrap');
    els.filterCodigo = document.getElementById('filterCodigo');
    els.filterDescripcion = document.getElementById('filterDescripcion');
    els.filterFamilia = document.getElementById('filterFamilia');
    els.filterEtapa = document.getElementById('filterEtapa');
    els.filterEstado = document.getElementById('filterEstado');
    els.filterCountLabel = document.getElementById('filterCountLabel');
    els.draftSaveIndicator = document.getElementById('draftSaveIndicator');
    els.btnLimpiarFiltros = document.getElementById('btnLimpiarFiltros');
    els.invTableBody = document.getElementById('invTableBody');

    // Modales
    els.modalFotos = document.getElementById('modalFotos');
    els.fotoModalContextHint = document.getElementById('fotoModalContextHint');
    els.formSubirFoto = document.getElementById('formSubirFoto');
    els.fotoFilaIdx = document.getElementById('fotoFilaIdx');
    els.fotoEtapa = document.getElementById('fotoEtapa');
    els.fotoCodigoItem = document.getElementById('fotoCodigoItem');
    els.fotoDescripcion = document.getElementById('fotoDescripcion');
    els.inputFotoCamara = document.getElementById('inputFotoCamara');
    els.inputFotoFiles = document.getElementById('inputFotoFiles');
    els.selectedPhotosHint = document.getElementById('selectedPhotosHint');
    els.btnSubirFotoSubmit = document.getElementById('btnSubirFotoSubmit');
    els.listaFotosInventario = document.getElementById('listaFotosInventario');

    els.modalItemExtra = document.getElementById('modalItemExtra');
    els.formItemExtra = document.getElementById('formItemExtra');
    els.extraEtapa = document.getElementById('extraEtapa');
    els.extraCodigo = document.getElementById('extraCodigo');
    els.extraDescripcion = document.getElementById('extraDescripcion');
    els.extraUn = document.getElementById('extraUn');
    els.extraCantidad = document.getElementById('extraCantidad');
    els.extraObservacion = document.getElementById('extraObservacion');

    els.modalConfig = document.getElementById('modalConfig');
    els.inputApiUrl = document.getElementById('inputApiUrl');
    els.btnGuardarConfig = document.getElementById('btnGuardarConfig');
    els.btnUsarModoLocal = document.getElementById('btnUsarModoLocal');
  }

  function initDefaults() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    els.inputFechaInv.value = yyyy + '-' + mm + '-' + dd;

    const savedResp = localStorage.getItem(Api.STORAGE_KEYS.RESPONSABLE) || '';
    els.globalResponsable.value = savedResp;

    renderEtapasChips();
    updateDrivePreviewText();
  }

  function bindEvents() {
    els.globalResponsable.addEventListener('input', function () {
      localStorage.setItem(Api.STORAGE_KEYS.RESPONSABLE, els.globalResponsable.value.trim());
    });

    els.tabBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        switchView(btn.dataset.view);
      });
    });

    els.btnIrCrearProyecto.addEventListener('click', function () {
      switchView('viewProyectos');
      els.inputNombreProyecto.focus();
    });

    els.selectProyecto.addEventListener('change', function () {
      updateProyectoHint();
      updateDrivePreviewText();
    });
    els.inputFechaInv.addEventListener('change', updateDrivePreviewText);
    els.inputTxtFile.addEventListener('change', handleTxtFileSelected);
    els.formNuevoInventario.addEventListener('submit', handleCrearInventario);
    els.btnRefreshData.addEventListener('click', refreshInitialData);

    // Proyectos
    els.btnAddEtapaManual.addEventListener('click', addManualEtapa);
    els.inputNuevaEtapa.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        addManualEtapa();
      }
    });
    els.btnAddSiguienteEtapa.addEventListener('click', addNextAutoEtapa);
    els.formProyecto.addEventListener('submit', handleGuardarProyecto);
    els.btnCancelarEdicionProyecto.addEventListener('click', resetFormProyecto);

    // Filtros colapsables en móvil
    els.btnToggleFiltersMobile.addEventListener('click', function () {
      const hidden = els.filtersBodyWrap.classList.toggle('hidden');
      els.btnToggleFiltersMobile.textContent = hidden ? 'Mostrar filtros' : 'Ocultar filtros';
    });

    els.filterCodigo.addEventListener('input', renderInventoryTable);
    els.filterDescripcion.addEventListener('input', renderInventoryTable);
    els.filterFamilia.addEventListener('change', renderInventoryTable);
    els.filterEtapa.addEventListener('change', renderInventoryTable);
    els.filterEstado.addEventListener('change', renderInventoryTable);
    els.btnLimpiarFiltros.addEventListener('click', clearFilters);

    // Eventos en tabla / tarjetas de inventario
    els.invTableBody.addEventListener('change', handleTableChange);
    els.invTableBody.addEventListener('input', handleTableInput);
    els.invTableBody.addEventListener('click', handleTableClick);

    // Acciones escritorio + móvil
    els.btnGuardarAvance.addEventListener('click', handleGuardarAvanceClick);
    els.btnGuardarAvanceMobile.addEventListener('click', handleGuardarAvanceClick);
    els.btnAbrirFotosGeneral.addEventListener('click', function () { openPhotoModal(null); });
    els.btnAbrirFotosMobile.addEventListener('click', function () { openPhotoModal(null); });
    els.btnAbrirItemExtra.addEventListener('click', openExtraItemModal);
    els.btnAbrirItemExtraMobile.addEventListener('click', openExtraItemModal);
    els.formItemExtra.addEventListener('submit', handleAddExtraItem);
    els.btnGenerarPdfDrive.addEventListener('click', handleGenerarPdfClick);
    els.btnGenerarPdfMobile.addEventListener('click', handleGenerarPdfClick);

    // Selección de fotos (Cámara o Galería)
    els.inputFotoCamara.addEventListener('change', function () {
      queueSelectedPhotoFiles(els.inputFotoCamara.files);
      els.inputFotoCamara.value = '';
    });
    els.inputFotoFiles.addEventListener('change', function () {
      queueSelectedPhotoFiles(els.inputFotoFiles.files);
      els.inputFotoFiles.value = '';
    });
    els.formSubirFoto.addEventListener('submit', handleSubirFotosSubmit);

    // Configuración API
    els.btnOpenConfig.addEventListener('click', function () {
      els.inputApiUrl.value = Api.getApiUrl();
      openModal('modalConfig');
    });
    els.btnGuardarConfig.addEventListener('click', handleSaveApiConfig);
    els.btnUsarModoLocal.addEventListener('click', handleSwitchToLocalMode);

    document.querySelectorAll('[data-close]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeModal(btn.dataset.close);
      });
    });
  }

  // =========================================================
  // UTILIDADES DE INTERFAZ
  // =========================================================
  function switchView(viewId) {
    document.querySelectorAll('.view-section').forEach(function (sec) {
      sec.classList.toggle('hidden', sec.id !== viewId);
    });
    els.tabBtns.forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.view === viewId);
    });
    window.scrollTo(0, 0);
  }

  function showBanner(msg, type) {
    els.statusBanner.textContent = msg;
    els.statusBanner.className = 'status-banner ' + (type || 'info');
    els.statusBanner.classList.remove('hidden');
    clearTimeout(showBanner._timer);
    if (type !== 'error') {
      showBanner._timer = setTimeout(function () {
        els.statusBanner.classList.add('hidden');
      }, 7000);
    }
  }

  function updateConnectionBadge() {
    if (Api.isRemoteMode()) {
      els.connectionBadge.textContent = 'Conectado a Drive';
      els.connectionBadge.className = 'badge badge-ok';
    } else {
      els.connectionBadge.textContent = 'Modo Prueba Local';
      els.connectionBadge.className = 'badge badge-warn';
    }
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function requireResponsable() {
    const resp = els.globalResponsable.value.trim();
    if (!resp) {
      showBanner('Escribe tu nombre en el campo "Responsable" (en la parte superior).', 'error');
      els.globalResponsable.focus();
      return null;
    }
    return resp;
  }

  function formatNumber(val) {
    if (val === '' || val === null || val === undefined) return '';
    const num = Number(val);
    if (isNaN(num)) return String(val);
    if (Math.floor(num) === num) return String(num);
    return num.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function formatDateDdMmYyyy(iso) {
    const clean = String(iso || '').substring(0, 10);
    const p = clean.split('-');
    if (p.length === 3) return p[2] + '/' + p[1] + '/' + p[0];
    return clean;
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Evalúa si a un ítem le falta un requisito obligatorio:
   * - Diferencia sin observación
   * - No Contable sin observación o sin foto (fotosCount < 1)
   */
  function getMissingRequirement(it) {
    const hasObs = Boolean(String(it.observacion || '').trim());
    const hasFoto = Number(it.fotosCount || 0) > 0;

    if (it.noContable || it.estadoItem === 'NO_CONTABLE') {
      if (!hasObs && !hasFoto) return 'OBS_Y_FOTO';
      if (!hasObs) return 'OBS';
      if (!hasFoto) return 'FOTO';
      return '';
    }

    if (it.estadoItem === 'DIFERENCIA' && !hasObs) {
      return 'OBS';
    }

    return '';
  }

  // =========================================================
  // DATOS INICIALES (PROYECTOS E INVENTARIOS)
  // =========================================================
  async function refreshInitialData() {
    try {
      els.btnRefreshData.disabled = true;
      const res = await Api.getInitData();
      state.proyectos = res.proyectos || [];
      state.inventarios = res.inventarios || [];
      renderSelectProyectos();
      renderListaProyectos();
      renderListaInventarios();
    } catch (err) {
      showBanner('Error al cargar datos: ' + err.message, 'error');
    } finally {
      els.btnRefreshData.disabled = false;
    }
  }

  function renderSelectProyectos() {
    const currentVal = els.selectProyecto.value;
    let html = '<option value="">-- Selecciona un proyecto --</option>';
    state.proyectos.forEach(function (p) {
      html += '<option value="' + escapeHtml(p.idProyecto) + '">' + escapeHtml(p.nombre) + '</option>';
    });
    els.selectProyecto.innerHTML = html;
    if (currentVal && state.proyectos.some(function (p) { return p.idProyecto === currentVal; })) {
      els.selectProyecto.value = currentVal;
    }
    updateProyectoHint();
    updateDrivePreviewText();
  }

  function updateProyectoHint() {
    const proy = state.proyectos.find(function (p) { return p.idProyecto === els.selectProyecto.value; });
    if (proy) {
      els.proyectoEtapasHint.textContent = 'Etapas registradas: ' + (proy.etapas.join(', ') || 'General');
    } else {
      els.proyectoEtapasHint.textContent = state.proyectos.length === 0
        ? 'Aún no hay proyectos registrados. Pulsa "+ Registrar nuevo proyecto".'
        : '';
    }
  }

  function updateDrivePreviewText() {
    const proy = state.proyectos.find(function (p) { return p.idProyecto === els.selectProyecto.value; });
    const nombre = proy ? proy.nombre : '[Proyecto]';
    const path = Api.buildDrivePathPreview(nombre, els.inputFechaInv.value);
    els.drivePathPreview.textContent = 'Carpeta Drive: ' + path + '  (TXT + Google Sheet propio + Registro Fotografico + PDF)';
  }

  // =========================================================
  // PROYECTOS Y ETAPAS
  // =========================================================
  function renderEtapasChips() {
    if (state.etapasFormProyecto.length === 0) {
      els.etapasChipsContainer.innerHTML = '<span class="muted">Agrega al menos una etapa (ej. E1)</span>';
      return;
    }
    els.etapasChipsContainer.innerHTML = state.etapasFormProyecto.map(function (et, idx) {
      return '<span class="chip">' + escapeHtml(et) +
        ' <button type="button" data-remove-etapa="' + idx + '" title="Quitar etapa">&times;</button></span>';
    }).join('');

    els.etapasChipsContainer.querySelectorAll('[data-remove-etapa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const i = Number(btn.dataset.removeEtapa);
        state.etapasFormProyecto.splice(i, 1);
        renderEtapasChips();
      });
    });
  }

  function addManualEtapa() {
    const val = els.inputNuevaEtapa.value.trim().toUpperCase();
    if (!val) return;
    if (!state.etapasFormProyecto.includes(val)) {
      state.etapasFormProyecto.push(val);
      renderEtapasChips();
    }
    els.inputNuevaEtapa.value = '';
    els.inputNuevaEtapa.focus();
  }

  function addNextAutoEtapa() {
    let maxNum = 0;
    state.etapasFormProyecto.forEach(function (et) {
      const m = et.match(/^E(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    const next = 'E' + (maxNum + 1);
    if (!state.etapasFormProyecto.includes(next)) {
      state.etapasFormProyecto.push(next);
      renderEtapasChips();
    }
  }

  async function handleGuardarProyecto(ev) {
    ev.preventDefault();
    const nombre = els.inputNombreProyecto.value.trim();
    if (!nombre) return;
    if (state.etapasFormProyecto.length === 0) {
      showBanner('Agrega al menos una etapa al proyecto (ej. E1).', 'error');
      return;
    }

    try {
      els.btnGuardarProyecto.disabled = true;
      const res = await Api.saveProyecto({
        idProyecto: els.editProyectoId.value,
        nombre: nombre,
        etapas: state.etapasFormProyecto.slice(),
        observaciones: els.inputObsProyecto.value.trim()
      });

      showBanner('Proyecto "' + res.proyecto.nombre + '" guardado.', 'success');
      resetFormProyecto();
      await refreshInitialData();
      els.selectProyecto.value = res.proyecto.idProyecto;
      updateProyectoHint();
      updateDrivePreviewText();
    } catch (err) {
      showBanner('Error al guardar proyecto: ' + err.message, 'error');
    } finally {
      els.btnGuardarProyecto.disabled = false;
    }
  }

  function resetFormProyecto() {
    els.editProyectoId.value = '';
    els.inputNombreProyecto.value = '';
    els.inputObsProyecto.value = '';
    state.etapasFormProyecto = ['E1'];
    els.formProyectoTitle.textContent = 'Registrar Proyecto';
    els.btnCancelarEdicionProyecto.classList.add('hidden');
    renderEtapasChips();
  }

  function renderListaProyectos() {
    if (state.proyectos.length === 0) {
      els.listaProyectosContainer.innerHTML = '<p class="muted">No hay proyectos registrados todavía.</p>';
      return;
    }

    els.listaProyectosContainer.innerHTML = state.proyectos.map(function (p) {
      const linkDrive = p.carpetaUrl
        ? '<a href="' + escapeHtml(p.carpetaUrl) + '" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Carpeta Drive</a>'
        : '';
      return '<div class="list-item">' +
        '<div class="list-item-info">' +
          '<strong>' + escapeHtml(p.nombre) + '</strong>' +
          '<div class="list-item-meta">Etapas: ' + escapeHtml(p.etapas.join(', ')) +
            (p.observaciones ? ' | ' + escapeHtml(p.observaciones) : '') +
          '</div>' +
        '</div>' +
        '<div class="list-item-actions">' +
          linkDrive +
          '<button type="button" class="btn btn-secondary btn-sm" data-edit-proy="' + escapeHtml(p.idProyecto) + '">Editar</button>' +
        '</div>' +
      '</div>';
    }).join('');

    els.listaProyectosContainer.querySelectorAll('[data-edit-proy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const p = state.proyectos.find(function (x) { return x.idProyecto === btn.dataset.editProy; });
        if (!p) return;
        els.editProyectoId.value = p.idProyecto;
        els.inputNombreProyecto.value = p.nombre;
        els.inputObsProyecto.value = p.observaciones || '';
        state.etapasFormProyecto = p.etapas.length ? p.etapas.slice() : ['E1'];
        els.formProyectoTitle.textContent = 'Editar Proyecto';
        els.btnCancelarEdicionProyecto.classList.remove('hidden');
        renderEtapasChips();
      });
    });
  }

  // =========================================================
  // LECTURA DEL TXT Y CREACIÓN DE INVENTARIO
  // =========================================================
  async function handleTxtFileSelected() {
    const file = els.inputTxtFile.files && els.inputTxtFile.files[0];
    state.parsedTxtCache = null;
    if (!file) {
      els.txtPreviewBox.classList.add('hidden');
      return;
    }

    try {
      const result = await TxtParser.readAndParseTxtFile(file);
      state.parsedTxtCache = {
        fileName: file.name,
        rawText: result.rawText,
        parsed: result.parsed
      };

      const p = result.parsed;
      let suggestionHtml = '';
      if (p.proyectoSugerido && state.proyectos.length === 0) {
        suggestionHtml = '<li>Proyecto detectado en TXT: <strong>' + escapeHtml(p.proyectoSugerido) +
          '</strong> <button type="button" id="btnAutoRegistrarProy" class="link-btn">(Registrar automáticamente)</button></li>';
      }

      els.txtPreviewList.innerHTML =
        '<li>Ítems válidos a inventariar: <strong>' + p.totalValid + '</strong></li>' +
        '<li>Filas descartadas (Familias 90s): <strong>' + p.discarded90s + '</strong></li>' +
        '<li>Etapas en archivo: <strong>' + escapeHtml(p.etapasDetectadas.join(', ') || 'General') + '</strong></li>' +
        '<li>Familias activas: <strong>' + p.familiasDetectadas.length + '</strong></li>' +
        suggestionHtml;

      els.txtPreviewBox.classList.remove('hidden');

      const btnAuto = document.getElementById('btnAutoRegistrarProy');
      if (btnAuto) {
        btnAuto.addEventListener('click', async function () {
          try {
            btnAuto.disabled = true;
            const res = await Api.saveProyecto({
              nombre: p.proyectoSugerido,
              etapas: p.etapasDetectadas.length ? p.etapasDetectadas : ['E1'],
              observaciones: 'Creado desde archivo TXT'
            });
            await refreshInitialData();
            els.selectProyecto.value = res.proyecto.idProyecto;
            updateProyectoHint();
            updateDrivePreviewText();
            showBanner('Proyecto "' + res.proyecto.nombre + '" creado y seleccionado.', 'success');
          } catch (e) {
            showBanner('No se pudo crear el proyecto automático: ' + e.message, 'error');
          }
        });
      }
    } catch (err) {
      showBanner('No se pudo leer el archivo TXT: ' + err.message, 'error');
    }
  }

  async function handleCrearInventario(ev) {
    ev.preventDefault();
    const responsable = requireResponsable();
    if (!responsable) return;

    const proy = state.proyectos.find(function (p) { return p.idProyecto === els.selectProyecto.value; });
    if (!proy) {
      showBanner('Selecciona un proyecto válido (o regístralo primero).', 'error');
      return;
    }

    const fecha = els.inputFechaInv.value;
    if (!fecha) {
      showBanner('Selecciona la fecha del inventario.', 'error');
      return;
    }

    if (!state.parsedTxtCache || state.parsedTxtCache.parsed.totalValid === 0) {
      showBanner('Carga un archivo TXT con ítems válidos.', 'error');
      return;
    }

    try {
      els.btnCrearInventario.disabled = true;
      els.btnCrearInventario.textContent = 'Creando Google Sheet y carpetas en Drive...';

      const res = await Api.createInventario({
        idProyecto: proy.idProyecto,
        nombreProyecto: proy.nombre,
        fechaInventario: fecha,
        responsable: responsable,
        txtFileName: state.parsedTxtCache.fileName,
        txtRawContent: state.parsedTxtCache.rawText,
        items: state.parsedTxtCache.parsed.items
      });

      showBanner('Inventario creado en: ' + res.rutaDrive, 'success');
      els.formNuevoInventario.reset();
      initDefaults();
      els.txtPreviewBox.classList.add('hidden');
      state.parsedTxtCache = null;

      await refreshInitialData();
      await openInventarioById(res.idInventario);
    } catch (err) {
      showBanner('Error al iniciar inventario: ' + err.message, 'error');
    } finally {
      els.btnCrearInventario.disabled = false;
      els.btnCrearInventario.textContent = 'Cargar TXT en Drive e Iniciar Conteo';
    }
  }

  function renderListaInventarios() {
    if (state.inventarios.length === 0) {
      els.listaInventariosContainer.innerHTML = '<p class="muted">No hay inventarios registrados aún.</p>';
      return;
    }

    els.listaInventariosContainer.innerHTML = state.inventarios.map(function (inv) {
      const badgeClass = inv.estado === 'Finalizado' ? 'badge-ok' : 'badge-warn';
      const sheetLink = inv.spreadsheetInvUrl
        ? '<a href="' + escapeHtml(inv.spreadsheetInvUrl) + '" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Sheet</a>'
        : '';
      const pdfLink = inv.pdfUrl
        ? '<a href="' + escapeHtml(inv.pdfUrl) + '" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">PDF</a>'
        : '';
      const folderLink = inv.carpetaMesUrl
        ? '<a href="' + escapeHtml(inv.carpetaMesUrl) + '" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Carpeta</a>'
        : '';

      return '<div class="list-item">' +
        '<div class="list-item-info">' +
          '<strong>' + escapeHtml(inv.nombreProyecto) + ' <span class="badge ' + badgeClass + '">' + escapeHtml(inv.estado) + '</span></strong>' +
          '<div class="list-item-meta">' +
            'Fecha: ' + escapeHtml(formatDateDdMmYyyy(inv.fechaInventario)) +
            ' | Avance: ' + Number(inv.itemsRevisados || 0) + ' / ' + Number(inv.totalItems || 0) +
          '</div>' +
        '</div>' +
        '<div class="list-item-actions">' +
          folderLink +
          sheetLink +
          pdfLink +
          '<button type="button" class="btn btn-primary btn-sm" data-open-inv="' + escapeHtml(inv.idInventario) + '">Abrir</button>' +
        '</div>' +
      '</div>';
    }).join('');

    els.listaInventariosContainer.querySelectorAll('[data-open-inv]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openInventarioById(btn.dataset.openInv);
      });
    });
  }

  // =========================================================
  // VISTA DE CONTEO (MÓVIL/TABLET) Y REVISIÓN (ESCRITORIO)
  // =========================================================
  async function openInventarioById(idInventario) {
    try {
      showBanner('Cargando inventario...', 'info');
      const res = await Api.getInventario(idInventario);
      state.activeInventario = res.inventario;
      state.activeItems = (res.items || []).map(function (it) {
        it.noContable = Boolean(it.noContable || it.estadoItem === 'NO_CONTABLE');
        return it;
      });
      state.activeFotos = res.fotos || [];
      state.hasUnsavedChanges = false;

      const draft = Api.getLocalDraft(idInventario);
      if (draft && Array.isArray(draft.items) && draft.items.length > 0 && Api.isRemoteMode()) {
        const useDraft = confirm(
          'Se encontró un borrador local en este dispositivo (' +
          draft.updatedAt.slice(0, 19).replace('T', ' ') +
          ') sin enviar a Google Sheets. ¿Deseas restaurarlo?'
        );
        if (useDraft) {
          state.activeItems = draft.items;
          state.hasUnsavedChanges = true;
        } else {
          Api.clearLocalDraft(idInventario);
        }
      }

      els.tabConteoBtn.disabled = false;
      populateFilterDropdowns();
      clearFilters(false);
      renderActiveHeader();
      renderProgressStats();
      renderInventoryTable();
      renderPhotosList();
      switchView('viewConteo');
      els.statusBanner.classList.add('hidden');
    } catch (err) {
      showBanner('No se pudo abrir el inventario: ' + err.message, 'error');
    }
  }

  function renderActiveHeader() {
    const inv = state.activeInventario;
    if (!inv) return;

    els.activeInvTitulo.textContent = inv.nombreProyecto + ' — ' + formatDateDdMmYyyy(inv.fechaInventario);
    const ruta = Api.buildDrivePathPreview(inv.nombreProyecto, inv.fechaInventario);
    els.activeInvMeta.textContent = 'Estado: ' + inv.estado + ' | Ruta Drive: ' + ruta;

    const links = [];
    if (inv.carpetaMesUrl) {
      links.push('<a href="' + escapeHtml(inv.carpetaMesUrl) + '" target="_blank" rel="noopener">📂 Carpeta Mes</a>');
    }
    if (inv.spreadsheetInvUrl) {
      links.push('<a href="' + escapeHtml(inv.spreadsheetInvUrl) + '" target="_blank" rel="noopener">📊 Google Sheet Inventario</a>');
    }
    if (inv.carpetaFotosUrl) {
      links.push('<a href="' + escapeHtml(inv.carpetaFotosUrl) + '" target="_blank" rel="noopener">📷 Carpeta Fotos</a>');
    }
    if (inv.pdfUrl) {
      links.push('<a href="' + escapeHtml(inv.pdfUrl) + '" target="_blank" rel="noopener">📑 PDF en Drive</a>');
    }
    els.activeInvLinks.innerHTML = links.join('');

    const countStr = String(state.activeFotos.length);
    els.fotosTotalBadge.textContent = countStr;
    els.fotosTotalBadgeMobile.textContent = countStr;
  }

  function populateFilterDropdowns() {
    const famMap = new Map();
    const etapasSet = new Set();

    state.activeItems.forEach(function (it) {
      if (it.etapa) etapasSet.add(it.etapa);
      if (it.familiaCod) {
        const label = it.familiaDesc ? (it.familiaCod + ' - ' + it.familiaDesc) : it.familiaCod;
        famMap.set(it.familiaCod, label);
      }
    });

    let famHtml = '<option value="">Todas las familias</option>';
    Array.from(famMap.entries())
      .sort(function (a, b) { return a[0].localeCompare(b[0]); })
      .forEach(function (entry) {
        famHtml += '<option value="' + escapeHtml(entry[0]) + '">' + escapeHtml(entry[1]) + '</option>';
      });
    els.filterFamilia.innerHTML = famHtml;

    let etHtml = '<option value="">Todas las etapas</option>';
    Array.from(etapasSet)
      .sort()
      .forEach(function (et) {
        etHtml += '<option value="' + escapeHtml(et) + '">' + escapeHtml(et) + '</option>';
      });
    els.filterEtapa.innerHTML = etHtml;
  }

  function clearFilters(shouldRender) {
    els.filterCodigo.value = '';
    els.filterDescripcion.value = '';
    els.filterFamilia.value = '';
    els.filterEtapa.value = '';
    els.filterEstado.value = '';
    if (shouldRender !== false) {
      renderInventoryTable();
    }
  }

  function getFilteredItems() {
    const qCod = els.filterCodigo.value.trim().toLowerCase();
    const qDesc = els.filterDescripcion.value.trim().toLowerCase();
    const qFam = els.filterFamilia.value;
    const qEtapa = els.filterEtapa.value;
    const qEstado = els.filterEstado.value;

    return state.activeItems.filter(function (it) {
      if (qCod && String(it.codigo || '').toLowerCase().indexOf(qCod) < 0) return false;
      if (qDesc && String(it.descripcion || '').toLowerCase().indexOf(qDesc) < 0) return false;
      if (qFam && String(it.familiaCod || '') !== qFam) return false;
      if (qEtapa && String(it.etapa || '') !== qEtapa) return false;
      if (qEstado) {
        if (qEstado === 'SIN_REQ') {
          if (!getMissingRequirement(it)) return false;
        } else if (it.estadoItem !== qEstado) {
          return false;
        }
      }
      return true;
    });
  }

  function computeRowClass(it) {
    if (getMissingRequirement(it)) return 'row-falta-req';
    if (it.noContable || it.estadoItem === 'NO_CONTABLE') return 'row-nocontable';
    if (it.estadoItem === 'CONFORME') return 'row-conforme';
    if (it.estadoItem === 'DIFERENCIA') return 'row-diferencia';
    return '';
  }

  function computeDifBadgeHtml(it) {
    if (it.noContable || it.estadoItem === 'NO_CONTABLE') {
      return '<span class="dif-pill dif-nc">No contable</span>';
    }
    if (it.conforme) {
      return '<span class="dif-pill dif-zero">OK</span>';
    }
    if (it.diferencia === '' || it.diferencia === null || it.diferencia === undefined) {
      return '';
    }
    const d = Number(it.diferencia);
    if (isNaN(d)) return '';
    if (d === 0) return '<span class="dif-pill dif-zero">OK</span>';
    if (d < 0) return '<span class="dif-pill dif-neg">' + formatNumber(Math.abs(d)) + ' Faltante(s)</span>';
    return '<span class="dif-pill dif-pos">' + formatNumber(d) + ' Sobrante(s)</span>';
  }

  function computeFotoBtnState(it) {
    const fotosCount = Number(it.fotosCount || 0);
    const missing = getMissingRequirement(it);
    const needsPhoto = (missing === 'FOTO' || missing === 'OBS_Y_FOTO');

    let cls = 'btn-foto-row';
    let label = '📷 Foto';
    if (needsPhoto) {
      cls += ' foto-required';
      label = '📷 Foto obligatoria *';
    } else if (fotosCount > 0) {
      cls += ' has-fotos';
      label = '📷 ' + fotosCount;
    }
    return { cls: cls, label: label };
  }

  function computeObsPlaceholder(it) {
    if (it.noContable || it.estadoItem === 'NO_CONTABLE') {
      return 'Motivo No Contable obligatorio *';
    }
    if (it.estadoItem === 'DIFERENCIA') {
      return 'Observación por diferencia obligatoria *';
    }
    return 'Observación opcional';
  }

  function renderInventoryTable() {
    const filtered = getFilteredItems();
    els.filterCountLabel.textContent = 'Mostrando ' + filtered.length + ' de ' + state.activeItems.length + ' ítems';

    if (filtered.length === 0) {
      els.invTableBody.innerHTML = '<tr><td colspan="10" class="muted" style="text-align:center;padding:20px;">No hay ítems que coincidan con los filtros seleccionados.</td></tr>';
      return;
    }

    const htmlRows = filtered.map(function (it) {
      const rowClass = computeRowClass(it);
      const isDisabledCant = Boolean(it.conforme || it.noContable);
      const cantValue = it.noContable
        ? ''
        : (it.conforme
          ? it.disponible
          : (it.cantidad !== '' && it.cantidad !== null && it.cantidad !== undefined ? it.cantidad : ''));

      const missing = getMissingRequirement(it);
      const needsObs = (missing === 'OBS' || missing === 'OBS_Y_FOTO');
      const famText = it.familiaCod ? (it.familiaCod + ' - ' + it.familiaDesc) : '';
      const fotoState = computeFotoBtnState(it);

      return '<tr class="' + rowClass + '" data-idx="' + it.filaIdx + '">' +
        '<td class="col-etapa"><span class="badge badge-etapa">' + escapeHtml(it.etapa) + '</span></td>' +
        '<td class="col-codigo">' +
          '<span class="mobile-label"><span class="badge badge-etapa">' + escapeHtml(it.etapa) + '</span></span> ' +
          escapeHtml(it.codigo) +
        '</td>' +
        '<td class="col-desc">' +
          escapeHtml(it.descripcion) +
          (famText ? '<span class="fam-sub">' + escapeHtml(famText) + '</span>' : '') +
        '</td>' +
        '<td class="col-un">' + escapeHtml(it.un) + '</td>' +
        '<td class="col-disp">' +
          '<span class="mobile-label">Disp: </span>' + formatNumber(it.disponible) +
          '<span class="mobile-label"> ' + escapeHtml(it.un) + '</span>' +
        '</td>' +
        '<td class="col-check">' +
          '<label class="check-toggle-wrap">' +
            '<input type="checkbox" class="check-conforme" data-role="conforme" ' + (it.conforme ? 'checked' : '') + ' />' +
            '<span class="mobile-label">Conforme</span>' +
          '</label>' +
        '</td>' +
        '<td class="col-nocont">' +
          '<label class="check-toggle-wrap">' +
            '<input type="checkbox" class="check-nocontable" data-role="nocontable" ' + (it.noContable ? 'checked' : '') + ' />' +
            '<span class="mobile-label">No contable</span>' +
          '</label>' +
        '</td>' +
        '<td class="col-cant">' +
          '<div class="cant-cell-wrap">' +
            '<input type="number" step="any" min="0" inputmode="decimal" class="input-cant" data-role="cantidad" ' +
              'value="' + escapeHtml(cantValue) + '" ' +
              (isDisabledCant ? 'disabled' : '') +
              ' placeholder="' + (it.noContable ? 'No contable' : 'Cantidad física') + '" />' +
            '<span data-role="dif-holder">' + computeDifBadgeHtml(it) + '</span>' +
          '</div>' +
        '</td>' +
        '<td class="col-obs">' +
          '<input type="text" class="input-obs ' + (needsObs ? 'obs-required' : '') + '" data-role="observacion" ' +
            'value="' + escapeHtml(it.observacion || '') + '" ' +
            'placeholder="' + computeObsPlaceholder(it) + '" />' +
        '</td>' +
        '<td class="col-foto">' +
          '<button type="button" class="' + fotoState.cls + '" data-role="foto">' +
            escapeHtml(fotoState.label) +
          '</button>' +
        '</td>' +
      '</tr>';
    });

    els.invTableBody.innerHTML = htmlRows.join('');
  }

  function findItemByFilaIdx(filaIdx) {
    const num = Number(filaIdx);
    return state.activeItems.find(function (x) { return Number(x.filaIdx) === num; });
  }

  function syncRowDom(tr, item) {
    tr.className = computeRowClass(item);
    const checkConf = tr.querySelector('[data-role="conforme"]');
    const checkNoCont = tr.querySelector('[data-role="nocontable"]');
    const cantInput = tr.querySelector('[data-role="cantidad"]');
    const difHolder = tr.querySelector('[data-role="dif-holder"]');
    const obsInput = tr.querySelector('[data-role="observacion"]');
    const fotoBtn = tr.querySelector('[data-role="foto"]');

    checkConf.checked = Boolean(item.conforme);
    checkNoCont.checked = Boolean(item.noContable);

    if (item.noContable) {
      cantInput.value = '';
      cantInput.disabled = true;
      cantInput.placeholder = 'No contable';
    } else if (item.conforme) {
      cantInput.value = item.disponible;
      cantInput.disabled = true;
      cantInput.placeholder = 'Cantidad física';
    } else {
      cantInput.disabled = false;
      cantInput.placeholder = 'Cantidad física';
    }

    difHolder.innerHTML = computeDifBadgeHtml(item);

    const missing = getMissingRequirement(item);
    const needsObs = (missing === 'OBS' || missing === 'OBS_Y_FOTO');
    obsInput.classList.toggle('obs-required', needsObs);
    obsInput.placeholder = computeObsPlaceholder(item);

    const fotoState = computeFotoBtnState(item);
    fotoBtn.className = fotoState.cls;
    fotoBtn.textContent = fotoState.label;
  }

  function markDirtyAndBackup() {
    state.hasUnsavedChanges = true;
    if (state.activeInventario) {
      Api.saveLocalDraft(state.activeInventario.idInventario, state.activeItems);
      els.draftSaveIndicator.textContent = 'Borrador local guardado';
    }
    renderProgressStats();
  }

  function handleTableChange(ev) {
    const target = ev.target;
    const role = target.dataset.role;
    if (role !== 'conforme' && role !== 'nocontable') return;

    const tr = target.closest('tr');
    if (!tr) return;
    const item = findItemByFilaIdx(tr.dataset.idx);
    if (!item) return;

    if (role === 'conforme') {
      if (target.checked) {
        item.conforme = true;
        item.noContable = false;
        item.cantidad = item.disponible;
        item.diferencia = 0;
        item.estadoItem = 'CONFORME';
      } else {
        item.conforme = false;
        item.cantidad = '';
        item.diferencia = '';
        item.estadoItem = 'PENDIENTE';
        const cantInput = tr.querySelector('[data-role="cantidad"]');
        cantInput.value = '';
        cantInput.disabled = false;
        cantInput.focus();
      }
    } else if (role === 'nocontable') {
      if (target.checked) {
        item.noContable = true;
        item.conforme = false;
        item.cantidad = '';
        item.diferencia = '';
        item.estadoItem = 'NO_CONTABLE';
        const obsInput = tr.querySelector('[data-role="observacion"]');
        if (!obsInput.value.trim()) {
          obsInput.focus();
        }
      } else {
        item.noContable = false;
        item.cantidad = '';
        item.diferencia = '';
        item.estadoItem = 'PENDIENTE';
      }
    }

    syncRowDom(tr, item);
    markDirtyAndBackup();
  }

  function handleTableInput(ev) {
    const target = ev.target;
    const role = target.dataset.role;
    if (role !== 'cantidad' && role !== 'observacion') return;

    const tr = target.closest('tr');
    if (!tr) return;
    const item = findItemByFilaIdx(tr.dataset.idx);
    if (!item) return;

    if (role === 'cantidad') {
      const raw = target.value.trim();
      if (raw === '') {
        item.cantidad = '';
        item.diferencia = '';
        item.estadoItem = 'PENDIENTE';
      } else {
        const num = parseFloat(raw);
        if (!isNaN(num)) {
          item.cantidad = num;
          const dif = Math.round((num - Number(item.disponible || 0)) * 1000) / 1000;
          item.diferencia = dif;
          item.estadoItem = (dif === 0) ? 'CONFORME' : 'DIFERENCIA';
        }
      }
    } else if (role === 'observacion') {
      item.observacion = target.value;
    }

    syncRowDom(tr, item);
    markDirtyAndBackup();
  }

  function handleTableClick(ev) {
    const btn = ev.target.closest('[data-role="foto"]');
    if (!btn) return;
    const tr = btn.closest('tr');
    if (!tr) return;
    const item = findItemByFilaIdx(tr.dataset.idx);
    if (item) {
      openPhotoModal(item);
    }
  }

  function renderProgressStats() {
    const total = state.activeItems.length;
    let conformes = 0;
    let diferencias = 0;
    let noContables = 0;
    let faltanReq = 0;

    state.activeItems.forEach(function (it) {
      if (getMissingRequirement(it)) faltanReq++;
      if (it.noContable || it.estadoItem === 'NO_CONTABLE') noContables++;
      else if (it.estadoItem === 'CONFORME') conformes++;
      else if (it.estadoItem === 'DIFERENCIA') diferencias++;
    });

    const revisados = conformes + diferencias + noContables;
    const pendientes = total - revisados;
    const pct = total > 0 ? Math.round((revisados / total) * 100) : 0;

    let text = revisados + ' / ' + total + ' revisados (' + pct + '%)  |  ' +
      'OK: ' + conformes + '  |  Dif: ' + diferencias + '  |  No contables: ' + noContables;
    if (pendientes > 0) text += '  |  Pendientes: ' + pendientes;
    if (faltanReq > 0) text += '  |  ⚠ Falta Obs/Foto: ' + faltanReq;

    els.progressStatsText.textContent = text;
    els.progressBarFill.style.width = pct + '%';
  }

  // =========================================================
  // GUARDAR AVANCE, ÍTEM EXTRA, FOTOS Y GENERAR PDF
  // =========================================================
  async function handleGuardarAvanceClick() {
    if (!state.activeInventario) return;
    const responsable = requireResponsable();
    if (!responsable) return;

    try {
      els.btnGuardarAvance.disabled = true;
      els.btnGuardarAvanceMobile.disabled = true;
      els.btnGuardarAvance.textContent = 'Guardando...';
      els.btnGuardarAvanceMobile.textContent = 'Guardando...';

      const res = await Api.saveAvance({
        idInventario: state.activeInventario.idInventario,
        responsable: responsable,
        items: state.activeItems
      });

      state.hasUnsavedChanges = false;
      state.activeInventario.responsable = responsable;
      state.activeInventario.itemsRevisados = res.itemsRevisados;
      state.activeInventario.itemsConDiferencia = res.itemsConDiferencia;
      els.draftSaveIndicator.textContent = 'Sincronizado: ' + res.ultimaActualizacion;
      showBanner('Avance guardado en el Google Sheet del inventario (' + res.itemsRevisados + ' / ' + res.totalItems + ').', 'success');
      renderActiveHeader();
      await refreshInitialData();
    } catch (err) {
      showBanner('Error al guardar avance: ' + err.message, 'error');
    } finally {
      els.btnGuardarAvance.disabled = false;
      els.btnGuardarAvanceMobile.disabled = false;
      els.btnGuardarAvance.textContent = 'Guardar Avance';
      els.btnGuardarAvanceMobile.textContent = 'Guardar';
    }
  }

  function openExtraItemModal() {
    els.formItemExtra.reset();
    const firstEtapa = els.filterEtapa.value || (state.activeItems[0] && state.activeItems[0].etapa) || 'E1';
    els.extraEtapa.value = firstEtapa;
    els.extraUn.value = 'UN';
    openModal('modalItemExtra');
  }

  function handleAddExtraItem(ev) {
    ev.preventDefault();
    const maxIdx = state.activeItems.reduce(function (acc, it) {
      return Math.max(acc, Number(it.filaIdx || 0));
    }, 0);

    const cant = parseFloat(els.extraCantidad.value);
    const nuevoItem = {
      filaIdx: maxIdx + 1,
      etapa: els.extraEtapa.value.trim().toUpperCase() || 'General',
      uniNegocio: 'EXTRA',
      descUnidadNeg: state.activeInventario ? state.activeInventario.nombreProyecto : '',
      codigo: els.extraCodigo.value.trim() || ('EXTRA-' + (maxIdx + 1)),
      descripcion: els.extraDescripcion.value.trim(),
      un: els.extraUn.value.trim().toUpperCase() || 'UN',
      disponible: 0,
      familiaCod: '00',
      familiaDesc: 'ADICIONAL / SOBRANTE EN BODEGA',
      conforme: false,
      noContable: false,
      estadoItem: 'DIFERENCIA',
      cantidad: isNaN(cant) ? 0 : cant,
      diferencia: isNaN(cant) ? 0 : cant,
      observacion: els.extraObservacion.value.trim(),
      fotosCount: 0,
      esExtra: true
    };

    state.activeItems.push(nuevoItem);
    closeModal('modalItemExtra');
    populateFilterDropdowns();
    renderInventoryTable();
    markDirtyAndBackup();
    showBanner('Ítem adicional "' + nuevoItem.descripcion + '" agregado.', 'success');
  }

  function openPhotoModal(item) {
    els.formSubirFoto.reset();
    state.pendingPhotoFiles = [];
    updatePendingPhotosHint();

    if (item) {
      els.fotoFilaIdx.value = String(item.filaIdx);
      els.fotoEtapa.value = item.etapa || '';
      els.fotoCodigoItem.value = item.codigo || '';
      els.fotoDescripcion.value = item.observacion || item.descripcion || '';
      els.fotoModalContextHint.innerHTML =
        'Adjuntando evidencia para ítem <strong>' + escapeHtml(item.codigo) + ' — ' + escapeHtml(item.descripcion) + '</strong>' +
        (item.noContable ? ' <em>(Obligatoria por No Contable)</em>' : '');
    } else {
      els.fotoFilaIdx.value = '';
      els.fotoEtapa.value = els.filterEtapa.value || '';
      els.fotoCodigoItem.value = '';
      els.fotoDescripcion.value = '';
      els.fotoModalContextHint.innerHTML =
        'Fotografía general del inventario (se guardará en la carpeta <strong>Registro Fotografico</strong> en Drive).';
    }
    renderPhotosList();
    openModal('modalFotos');
  }

  function queueSelectedPhotoFiles(fileList) {
    if (!fileList || fileList.length === 0) return;
    for (let i = 0; i < fileList.length; i++) {
      state.pendingPhotoFiles.push(fileList[i]);
    }
    updatePendingPhotosHint();
  }

  function updatePendingPhotosHint() {
    const count = state.pendingPhotoFiles.length;
    if (count === 0) {
      els.selectedPhotosHint.textContent = 'Ninguna imagen seleccionada todavía.';
      els.btnSubirFotoSubmit.disabled = true;
    } else {
      els.selectedPhotosHint.textContent = count + ' imagen(es) lista(s) para subir a Drive.';
      els.btnSubirFotoSubmit.disabled = false;
    }
  }

  async function handleSubirFotosSubmit(ev) {
    ev.preventDefault();
    if (!state.activeInventario) return;
    const responsable = requireResponsable();
    if (!responsable) return;

    if (state.pendingPhotoFiles.length === 0) return;

    const filaIdx = els.fotoFilaIdx.value ? Number(els.fotoFilaIdx.value) : null;
    const etapa = els.fotoEtapa.value.trim();
    const codigoItem = els.fotoCodigoItem.value.trim();
    const descripcionFoto = els.fotoDescripcion.value.trim();

    try {
      els.btnSubirFotoSubmit.disabled = true;

      for (let i = 0; i < state.pendingPhotoFiles.length; i++) {
        els.btnSubirFotoSubmit.textContent = 'Subiendo foto ' + (i + 1) + ' de ' + state.pendingPhotoFiles.length + '...';
        const compressed = await Api.compressImageFile(state.pendingPhotoFiles[i]);
        const res = await Api.uploadFoto({
          idInventario: state.activeInventario.idInventario,
          filaIdx: filaIdx,
          etapa: etapa,
          codigoItem: codigoItem,
          descripcionFoto: descripcionFoto,
          responsable: responsable,
          mimeType: compressed.mimeType,
          base64Data: compressed.base64Data
        });

        if (res.foto) {
          state.activeFotos.push(res.foto);
        }
        if (filaIdx) {
          const item = findItemByFilaIdx(filaIdx);
          if (item) {
            item.fotosCount = Number(item.fotosCount || 0) + 1;
          }
        }
      }

      state.pendingPhotoFiles = [];
      updatePendingPhotosHint();

      const countStr = String(state.activeFotos.length);
      els.fotosTotalBadge.textContent = countStr;
      els.fotosTotalBadgeMobile.textContent = countStr;

      renderPhotosList();
      renderInventoryTable();
      markDirtyAndBackup();
      showBanner('Fotografía(s) guardada(s) en "Registro Fotografico" en Drive.', 'success');
    } catch (err) {
      showBanner('Error al subir fotografía: ' + err.message, 'error');
      updatePendingPhotosHint();
    } finally {
      els.btnSubirFotoSubmit.textContent = 'Subir a Registro Fotográfico';
    }
  }

  function renderPhotosList() {
    if (!state.activeFotos || state.activeFotos.length === 0) {
      els.listaFotosInventario.innerHTML = '<p class="muted">Aún no se han cargado fotografías en este inventario.</p>';
      return;
    }

    els.listaFotosInventario.innerHTML = state.activeFotos.slice().reverse().map(function (f) {
      const link = f.driveFileUrl
        ? '<a href="' + escapeHtml(f.driveFileUrl) + '" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Ver en Drive</a>'
        : '<span class="badge badge-warn">Simulado local</span>';
      return '<div class="list-item">' +
        '<div class="list-item-info">' +
          '<strong>' + escapeHtml(f.nombreArchivo) + '</strong>' +
          '<div class="list-item-meta">' +
            (f.etapa ? 'Etapa: ' + escapeHtml(f.etapa) + ' | ' : '') +
            (f.codigoItem ? 'Ítem: ' + escapeHtml(f.codigoItem) + ' | ' : 'General | ') +
            escapeHtml(f.descripcionFoto || '') +
          '</div>' +
        '</div>' +
        '<div class="list-item-actions">' + link + '</div>' +
      '</div>';
    }).join('');
  }

  async function handleGenerarPdfClick() {
    if (!state.activeInventario) return;
    const responsable = requireResponsable();
    if (!responsable) return;

    // 1. Validar diferencias sin observación y No Contables sin observación o sin foto
    const incompletos = state.activeItems.filter(function (it) {
      return Boolean(getMissingRequirement(it));
    });

    if (incompletos.length > 0) {
      clearFilters(false);
      els.filterEstado.value = 'SIN_REQ';
      renderInventoryTable();
      showBanner(
        'Hay ' + incompletos.length + ' ítem(s) incompletos: los ítems con diferencia requieren Observación, y los No Contables requieren Observación y al menos 1 Foto.',
        'error'
      );
      return;
    }

    // 2. Advertir si quedan ítems pendientes por revisar
    const pendientes = state.activeItems.filter(function (it) { return it.estadoItem === 'PENDIENTE'; });
    if (pendientes.length > 0) {
      const ok = confirm(
        'Atención: Aún quedan ' + pendientes.length + ' ítem(s) pendientes sin revisar.\n\n' +
        '¿Deseas finalizar de todas formas y guardar el PDF en Google Drive?'
      );
      if (!ok) return;
    }

    try {
      els.btnGenerarPdfDrive.disabled = true;
      els.btnGenerarPdfMobile.disabled = true;
      els.btnGenerarPdfDrive.textContent = 'Generando PDF en Drive...';
      els.btnGenerarPdfMobile.textContent = 'Generando...';

      const res = await Api.generarPdf({
        idInventario: state.activeInventario.idInventario,
        responsable: responsable,
        items: state.activeItems
      });

      state.hasUnsavedChanges = false;
      state.activeInventario.estado = 'Finalizado';
      if (res.pdfUrl) {
        state.activeInventario.pdfUrl = res.pdfUrl;
      }

      renderActiveHeader();
      await refreshInitialData();

      if (res.local) {
        showBanner(
          'Prueba local finalizada (' + res.pdfFileName + '). Conecta la URL de Apps Script para guardar el PDF real directamente en Google Drive.',
          'info'
        );
      } else {
        showBanner('PDF "' + res.pdfFileName + '" generado y guardado únicamente en la carpeta del mes en Google Drive.', 'success');
      }
    } catch (err) {
      showBanner('Error al generar el PDF en Drive: ' + err.message, 'error');
    } finally {
      els.btnGenerarPdfDrive.disabled = false;
      els.btnGenerarPdfMobile.disabled = false;
      els.btnGenerarPdfDrive.textContent = 'Finalizar y Guardar PDF en Drive';
      els.btnGenerarPdfMobile.textContent = 'Finalizar PDF';
    }
  }

  // =========================================================
  // CONFIGURACIÓN DE URL APPS SCRIPT
  // =========================================================
  async function handleSaveApiConfig() {
    const url = els.inputApiUrl.value.trim();
    if (!url) {
      showBanner('Ingresa una URL válida de Apps Script (o pulsa "Usar Modo Prueba Local").', 'error');
      return;
    }

    try {
      els.btnGuardarConfig.disabled = true;
      els.btnGuardarConfig.textContent = 'Probando conexión...';
      Api.setApiUrl(url);
      await Api.ping();
      updateConnectionBadge();
      closeModal('modalConfig');
      showBanner('Conectado exitosamente con Google Apps Script.', 'success');
      await refreshInitialData();
    } catch (err) {
      updateConnectionBadge();
      showBanner('No se pudo conectar con esa URL: ' + err.message, 'error');
    } finally {
      els.btnGuardarConfig.disabled = false;
      els.btnGuardarConfig.textContent = 'Guardar y Probar Conexión';
    }
  }

  async function handleSwitchToLocalMode() {
    Api.setApiUrl('');
    els.inputApiUrl.value = '';
    updateConnectionBadge();
    closeModal('modalConfig');
    showBanner('Modo Prueba Local activado.', 'info');
    await refreshInitialData();
  }
})();
