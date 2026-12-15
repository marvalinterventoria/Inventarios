/**
 * APP CONTROLLER - INTERFAZ MINIMALISTA GLASSMORPHISM (SLATE BLUE-GRAY)
 * - Identificación automática del proyecto al subir el TXT (sin importar cuántas etapas vengan).
 * - Bloqueo en modo "Solo visualización" cuando un inventario está Finalizado.
 * - Check y selector de Fecha de Vencimiento por ítem con alerta de producto vencido.
 * - Sin enlaces externos a Drive/Sheet/PDF (solo botón Generar PDF con validaciones).
 */
(function () {
  'use strict';

  const state = {
    proyectos: [],
    inventarios: [],
    etapasFormProyecto: ['E1'],
    returnToNewInvAfterProject: false,
    parsedTxtCache: null,

    activeInventario: null,
    activeItems: [],
    activeFotos: [],
    detailFilaIdx: null,
    detailMode: 'CONTAR', // 'CONFORME' | 'CONTAR' | 'NO_CONTABLE'

    filters: {
      query: '',
      scope: 'ALL',
      etapa: '',
      estado: '',
      familia: ''
    },

    editVersion: 0,
    syncedVersion: 0,
    isSyncing: false,
    syncTimer: null,

    pendingResponsableCallback: null
  };

  const els = {};

  document.addEventListener('DOMContentLoaded', initApp);

  async function initApp() {
    initTheme();
    cacheDom();
    bindEvents();
    initDefaultDate();
    renderUserChip();
    await refreshInitialData();
  }

  // =========================================================
  // SISTEMA DE TEMA CLARO / OSCURO (SISTEMA + MANUAL)
  // =========================================================
  function initTheme() {
    const saved = localStorage.getItem(Api.STORAGE_KEYS.THEME_PREF);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    if (saved === 'dark' || saved === 'light') {
      applyTheme(saved);
    } else {
      applyTheme(mq.matches ? 'dark' : 'light');
    }

    mq.addEventListener('change', function (e) {
      if (!localStorage.getItem(Api.STORAGE_KEYS.THEME_PREF)) {
        applyTheme(e.matches ? 'dark' : 'light');
      }
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const sun = document.getElementById('iconSun');
    const moon = document.getElementById('iconMoon');
    if (sun && moon) {
      sun.classList.toggle('hidden', theme !== 'dark');
      moon.classList.toggle('hidden', theme === 'dark');
    }
  }

  function toggleThemeManual() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(Api.STORAGE_KEYS.THEME_PREF, next);
    applyTheme(next);
  }

  // =========================================================
  // REFERENCIAS DOM Y EVENTOS
  // =========================================================
  function cacheDom() {
    els.btnThemeToggle = document.getElementById('btnThemeToggle');
    els.iconSun = document.getElementById('iconSun');
    els.iconMoon = document.getElementById('iconMoon');
    els.btnUserChip = document.getElementById('btnUserChip');
    els.userAvatarInitials = document.getElementById('userAvatarInitials');
    els.userDisplayName = document.getElementById('userDisplayName');
    els.toastBanner = document.getElementById('toastBanner');

    els.allNavButtons = document.querySelectorAll('[data-view]');
    els.desktopNavConteo = document.getElementById('desktopNavConteo');
    els.dockBtnConteo = document.getElementById('dockBtnConteo');
    els.desktopActiveDot = document.getElementById('desktopActiveDot');
    els.dockActiveDot = document.getElementById('dockActiveDot');

    // Vista Home
    els.btnRefreshHome = document.getElementById('btnRefreshHome');
    els.btnOpenNewInv = document.getElementById('btnOpenNewInv');
    els.inProgressBlock = document.getElementById('inProgressBlock');
    els.inProgressList = document.getElementById('inProgressList');
    els.completedBlock = document.getElementById('completedBlock');
    els.completedList = document.getElementById('completedList');
    els.homeEmptyState = document.getElementById('homeEmptyState');
    els.homeEmptyText = document.getElementById('homeEmptyText');

    // Vista Proyectos
    els.btnNewProjectModal = document.getElementById('btnNewProjectModal');
    els.projectsGrid = document.getElementById('projectsGrid');

    // Vista Conteo
    els.activeInvProject = document.getElementById('activeInvProject');
    els.syncStatusPill = document.getElementById('syncStatusPill');
    els.activeInvDate = document.getElementById('activeInvDate');
    els.activeProgressCompact = document.getElementById('activeProgressCompact');
    els.slimProgressFill = document.getElementById('slimProgressFill');
    els.btnOpenGeneralPhotos = document.getElementById('btnOpenGeneralPhotos');
    els.generalPhotosCount = document.getElementById('generalPhotosCount');
    els.btnOpenExtraItem = document.getElementById('btnOpenExtraItem');
    els.btnFinishPdf = document.getElementById('btnFinishPdf');

    // Buscador único y popover de filtros
    els.omniSearchInput = document.getElementById('omniSearchInput');
    els.btnClearSearchText = document.getElementById('btnClearSearchText');
    els.btnToggleFilterMenu = document.getElementById('btnToggleFilterMenu');
    els.activeFilterCountBadge = document.getElementById('activeFilterCountBadge');
    els.filterPopover = document.getElementById('filterPopover');
    els.searchScopePills = document.getElementById('searchScopePills');
    els.popoverEtapasGroup = document.getElementById('popoverEtapasGroup');
    els.filterEtapaPills = document.getElementById('filterEtapaPills');
    els.filterEstadoPills = document.getElementById('filterEstadoPills');
    els.filterFamiliaSelect = document.getElementById('filterFamiliaSelect');
    els.resultsCounterText = document.getElementById('resultsCounterText');
    els.btnResetAllFilters = document.getElementById('btnResetAllFilters');
    els.activeFilterChips = document.getElementById('activeFilterChips');

    // Contenedores de ítems
    els.mobileCardsContainer = document.getElementById('mobileCardsContainer');
    els.desktopTableBody = document.getElementById('desktopTableBody');

    // Modal Ficha Detalle de Ítem
    els.modalItemDetail = document.getElementById('modalItemDetail');
    els.detailPositionText = document.getElementById('detailPositionText');
    els.detailCodigoPill = document.getElementById('detailCodigoPill');
    els.detailEtapaPill = document.getElementById('detailEtapaPill');
    els.detailDispPill = document.getElementById('detailDispPill');
    els.detailDescripcion = document.getElementById('detailDescripcion');
    els.detailFamilia = document.getElementById('detailFamilia');
    els.btnModeConforme = document.getElementById('btnModeConforme');
    els.btnModeContar = document.getElementById('btnModeContar');
    els.btnModeNoContable = document.getElementById('btnModeNoContable');
    els.detailCantidadBlock = document.getElementById('detailCantidadBlock');
    els.detailInputCantidad = document.getElementById('detailInputCantidad');
    els.detailDiffBadge = document.getElementById('detailDiffBadge');
    els.detailInputObs = document.getElementById('detailInputObs');
    els.detailObsReqTag = document.getElementById('detailObsReqTag');
    els.detailCheckVencimiento = document.getElementById('detailCheckVencimiento');
    els.detailVencReqTag = document.getElementById('detailVencReqTag');
    els.detailVencimientoWrap = document.getElementById('detailVencimientoWrap');
    els.detailInputVencimiento = document.getElementById('detailInputVencimiento');
    els.detailExpiredBadge = document.getElementById('detailExpiredBadge');
    els.detailFotoReqTag = document.getElementById('detailFotoReqTag');
    els.detailPhotoActionsWrap = document.getElementById('detailPhotoActionsWrap');
    els.lblItemCamBtn = document.getElementById('lblItemCamBtn');
    els.inputItemCam = document.getElementById('inputItemCam');
    els.inputItemGallery = document.getElementById('inputItemGallery');
    els.detailItemPhotosList = document.getElementById('detailItemPhotosList');
    els.btnPrevItem = document.getElementById('btnPrevItem');
    els.btnDoneItem = document.getElementById('btnDoneItem');
    els.btnNextItem = document.getElementById('btnNextItem');

    // Modal Nuevo Inventario
    els.modalNuevoInventario = document.getElementById('modalNuevoInventario');
    els.formNuevoInventario = document.getElementById('formNuevoInventario');
    els.selectProyecto = document.getElementById('selectProyecto');
    els.autoMatchedProjectHint = document.getElementById('autoMatchedProjectHint');
    els.btnQuickCreateProject = document.getElementById('btnQuickCreateProject');
    els.inputFechaInv = document.getElementById('inputFechaInv');
    els.inputTxtFile = document.getElementById('inputTxtFile');
    els.txtDropzoneText = document.getElementById('txtDropzoneText');
    els.txtParsedPills = document.getElementById('txtParsedPills');
    els.btnSubmitNuevoInv = document.getElementById('btnSubmitNuevoInv');

    // Modal Proyecto
    els.modalProyecto = document.getElementById('modalProyecto');
    els.modalProyectoTitle = document.getElementById('modalProyectoTitle');
    els.formProyecto = document.getElementById('formProyecto');
    els.editProyectoId = document.getElementById('editProyectoId');
    els.inputNombreProyecto = document.getElementById('inputNombreProyecto');
    els.btnAddNextStage = document.getElementById('btnAddNextStage');
    els.etapasChipsBox = document.getElementById('etapasChipsBox');
    els.inputCustomStage = document.getElementById('inputCustomStage');
    els.btnAddCustomStage = document.getElementById('btnAddCustomStage');
    els.inputObsProyecto = document.getElementById('inputObsProyecto');
    els.btnSaveProyecto = document.getElementById('btnSaveProyecto');

    // Modal Fotos General
    els.modalFotosGeneral = document.getElementById('modalFotosGeneral');
    els.genFotoUploadBlock = document.getElementById('genFotoUploadBlock');
    els.genFotoDesc = document.getElementById('genFotoDesc');
    els.lblGenCamBtn = document.getElementById('lblGenCamBtn');
    els.inputGenCam = document.getElementById('inputGenCam');
    els.inputGenGallery = document.getElementById('inputGenGallery');
    els.generalPhotosGallery = document.getElementById('generalPhotosGallery');

    // Modal Ítem Extra
    els.modalItemExtra = document.getElementById('modalItemExtra');
    els.formItemExtra = document.getElementById('formItemExtra');
    els.extraEtapa = document.getElementById('extraEtapa');
    els.extraCodigo = document.getElementById('extraCodigo');
    els.extraDescripcion = document.getElementById('extraDescripcion');
    els.extraUn = document.getElementById('extraUn');
    els.extraCantidad = document.getElementById('extraCantidad');
    els.extraObservacion = document.getElementById('extraObservacion');

    // Modal Responsable
    els.modalResponsable = document.getElementById('modalResponsable');
    els.formResponsable = document.getElementById('formResponsable');
    els.inputResponsableModal = document.getElementById('inputResponsableModal');
  }

  function bindEvents() {
    applyTheme(document.documentElement.getAttribute('data-theme') || 'light');
    els.btnThemeToggle.addEventListener('click', toggleThemeManual);

    els.btnUserChip.addEventListener('click', function () {
      openResponsableModal(null);
    });
    els.formResponsable.addEventListener('submit', handleResponsableSubmit);

    els.allNavButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        switchView(btn.dataset.view);
      });
    });

    // Home y Nuevo Inventario
    els.btnRefreshHome.addEventListener('click', refreshInitialData);
    els.btnOpenNewInv.addEventListener('click', openNewInventoryModal);
    els.selectProyecto.addEventListener('change', function () {
      els.autoMatchedProjectHint.classList.add('hidden');
    });
    els.inputTxtFile.addEventListener('change', handleTxtSelected);
    els.formNuevoInventario.addEventListener('submit', handleCreateInventarioSubmit);
    els.btnQuickCreateProject.addEventListener('click', function () {
      state.returnToNewInvAfterProject = true;
      closeModal('modalNuevoInventario');
      openProjectModal(null, state.parsedTxtCache ? state.parsedTxtCache.parsed : null);
    });

    // Proyectos
    els.btnNewProjectModal.addEventListener('click', function () {
      state.returnToNewInvAfterProject = false;
      openProjectModal(null, null);
    });
    els.btnAddNextStage.addEventListener('click', addNextAutoStage);
    els.btnAddCustomStage.addEventListener('click', addCustomStage);
    els.inputCustomStage.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCustomStage();
      }
    });
    els.formProyecto.addEventListener('submit', handleSaveProjectSubmit);

    // Buscador único y Popover "Filtrar por"
    els.omniSearchInput.addEventListener('input', function () {
      state.filters.query = els.omniSearchInput.value;
      els.btnClearSearchText.classList.toggle('hidden', !state.filters.query);
      renderItemsView();
    });
    els.btnClearSearchText.addEventListener('click', function () {
      els.omniSearchInput.value = '';
      state.filters.query = '';
      els.btnClearSearchText.classList.add('hidden');
      renderItemsView();
      els.omniSearchInput.focus();
    });
    els.btnToggleFilterMenu.addEventListener('click', function (e) {
      e.stopPropagation();
      els.filterPopover.classList.toggle('hidden');
    });
    document.addEventListener('click', function (e) {
      if (!els.filterPopover.classList.contains('hidden')) {
        if (!els.filterPopover.contains(e.target) && !els.btnToggleFilterMenu.contains(e.target)) {
          els.filterPopover.classList.add('hidden');
        }
      }
    });

    els.searchScopePills.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-scope]');
      if (!btn) return;
      state.filters.scope = btn.dataset.scope;
      updateFilterUiState();
      renderItemsView();
    });

    els.filterEtapaPills.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-etapa]');
      if (!btn) return;
      state.filters.etapa = btn.dataset.etapa;
      updateFilterUiState();
      renderItemsView();
    });

    els.filterEstadoPills.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-estado]');
      if (!btn) return;
      state.filters.estado = btn.dataset.estado;
      updateFilterUiState();
      renderItemsView();
    });

    els.filterFamiliaSelect.addEventListener('change', function () {
      state.filters.familia = els.filterFamiliaSelect.value;
      updateFilterUiState();
      renderItemsView();
    });

    els.btnResetAllFilters.addEventListener('click', function () {
      resetFilters();
      renderItemsView();
    });

    // Listado de ítems
    els.mobileCardsContainer.addEventListener('click', handleItemListClick);
    els.desktopTableBody.addEventListener('click', handleItemListClick);

    // Ficha de detalle del ítem
    els.btnModeConforme.addEventListener('click', function () { setDetailMode('CONFORME'); });
    els.btnModeContar.addEventListener('click', function () { setDetailMode('CONTAR'); });
    els.btnModeNoContable.addEventListener('click', function () { setDetailMode('NO_CONTABLE'); });
    els.detailInputCantidad.addEventListener('input', handleDetailCantidadInput);
    els.detailInputObs.addEventListener('input', handleDetailObsInput);
    els.detailCheckVencimiento.addEventListener('change', handleDetailVencCheckChange);
    els.detailInputVencimiento.addEventListener('change', handleDetailVencDateChange);
    els.detailInputVencimiento.addEventListener('input', handleDetailVencDateChange);

    els.inputItemCam.addEventListener('change', function () {
      uploadPhotosForCurrentItem(els.inputItemCam.files);
      els.inputItemCam.value = '';
    });
    els.inputItemGallery.addEventListener('change', function () {
      uploadPhotosForCurrentItem(els.inputItemGallery.files);
      els.inputItemGallery.value = '';
    });
    els.btnPrevItem.addEventListener('click', function () { navigateDetailItem(-1); });
    els.btnNextItem.addEventListener('click', function () { navigateDetailItem(1); });
    els.btnDoneItem.addEventListener('click', function () {
      closeModal('modalItemDetail');
      flushSyncNow();
    });

    // Acciones superiores en Conteo
    els.btnOpenGeneralPhotos.addEventListener('click', function () {
      els.genFotoUploadBlock.classList.toggle('hidden', isReadOnly());
      renderGeneralPhotosList();
      openModal('modalFotosGeneral');
    });
    els.inputGenCam.addEventListener('change', function () {
      uploadGeneralPhotos(els.inputGenCam.files);
      els.inputGenCam.value = '';
    });
    els.inputGenGallery.addEventListener('change', function () {
      uploadGeneralPhotos(els.inputGenGallery.files);
      els.inputGenGallery.value = '';
    });

    els.btnOpenExtraItem.addEventListener('click', openExtraItemModal);
    els.formItemExtra.addEventListener('submit', handleAddExtraItemSubmit);
    els.btnFinishPdf.addEventListener('click', handleFinishPdfClick);

    document.querySelectorAll('[data-close]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const targetModal = btn.dataset.close;
        closeModal(targetModal);
        if (targetModal === 'modalItemDetail') flushSyncNow();
      });
    });

    document.querySelectorAll('.modal-overlay').forEach(function (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) {
          overlay.classList.add('hidden');
          if (overlay.id === 'modalItemDetail') flushSyncNow();
        }
      });
    });
  }

  // =========================================================
  // UTILIDADES GENERALES, SOLO LECTURA Y VENCIMIENTO
  // =========================================================
  function isReadOnly() {
    return Boolean(state.activeInventario && state.activeInventario.estado === 'Finalizado');
  }

  function isItemExpired(it) {
    if (!it || !it.tieneVencimiento || !it.fechaVencimiento) return false;
    const invDate = state.activeInventario ? String(state.activeInventario.fechaInventario || '').substring(0, 10) : '';
    const expDate = String(it.fechaVencimiento || '').substring(0, 10);
    return Boolean(invDate && expDate && expDate < invDate);
  }

  function initDefaultDate() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    els.inputFechaInv.value = yyyy + '-' + mm + '-' + dd;
  }

  function getResponsable() {
    return (localStorage.getItem(Api.STORAGE_KEYS.RESPONSABLE) || '').trim();
  }

  function renderUserChip() {
    const name = getResponsable();
    if (!name) {
      els.userAvatarInitials.textContent = '?';
      els.userDisplayName.textContent = 'Tu nombre';
      return;
    }
    const parts = name.split(/\s+/).filter(Boolean);
    const initials = parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : parts[0].substring(0, 2).toUpperCase();
    els.userAvatarInitials.textContent = initials;
    els.userDisplayName.textContent = parts[0];
  }

  function ensureResponsable(callback) {
    const name = getResponsable();
    if (name) {
      callback(name);
      return;
    }
    openResponsableModal(callback);
  }

  function openResponsableModal(callback) {
    state.pendingResponsableCallback = callback || null;
    els.inputResponsableModal.value = getResponsable();
    openModal('modalResponsable');
    setTimeout(function () { els.inputResponsableModal.focus(); }, 60);
  }

  function handleResponsableSubmit(e) {
    e.preventDefault();
    const val = els.inputResponsableModal.value.trim();
    if (!val) return;
    localStorage.setItem(Api.STORAGE_KEYS.RESPONSABLE, val);
    renderUserChip();
    closeModal('modalResponsable');
    const cb = state.pendingResponsableCallback;
    state.pendingResponsableCallback = null;
    if (typeof cb === 'function') cb(val);
  }

  function switchView(viewId) {
    document.querySelectorAll('.view-page').forEach(function (p) {
      p.classList.toggle('hidden', p.id !== viewId);
    });
    els.allNavButtons.forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.view === viewId);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function showToast(msg, type) {
    els.toastBanner.textContent = msg;
    els.toastBanner.className = 'toast-glass ' + (type || '');
    els.toastBanner.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      els.toastBanner.classList.add('hidden');
    }, type === 'error' ? 5500 : 3400);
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

  function getMissingRequirement(it) {
    const hasObs = Boolean(String(it.observacion || '').trim());
    const hasFoto = Number(it.fotosCount || 0) > 0;

    if (it.tieneVencimiento && !String(it.fechaVencimiento || '').trim()) {
      return 'FECHA_VENC';
    }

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
  // CARGA INICIAL: HOME (INVENTARIOS) Y PROYECTOS
  // =========================================================
  async function refreshInitialData() {
    try {
      els.homeEmptyText.textContent = 'Sincronizando...';
      const res = await Api.getInitData();
      state.proyectos = res.proyectos || [];
      state.inventarios = res.inventarios || [];
      renderHomeInventarios();
      renderProjectsGrid();
      populateProjectSelect();
    } catch (err) {
      els.homeEmptyText.textContent = 'No se pudo cargar la información.';
      showToast(err.message, 'error');
    }
  }

  function renderHomeInventarios() {
    const inProg = state.inventarios.filter(function (i) { return i.estado !== 'Finalizado'; });
    const done = state.inventarios.filter(function (i) { return i.estado === 'Finalizado'; });

    if (state.inventarios.length === 0) {
      els.inProgressBlock.classList.add('hidden');
      els.completedBlock.classList.add('hidden');
      els.homeEmptyState.classList.remove('hidden');
      els.homeEmptyText.textContent = 'Aún no hay inventarios registrados. Pulsa "+ Nuevo" para comenzar.';
      return;
    }

    els.homeEmptyState.classList.add('hidden');

    if (inProg.length > 0) {
      els.inProgressBlock.classList.remove('hidden');
      els.inProgressList.innerHTML = inProg.map(function (inv) { return buildHomeInvCard(inv, false); }).join('');
    } else {
      els.inProgressBlock.classList.add('hidden');
    }

    if (done.length > 0) {
      els.completedBlock.classList.remove('hidden');
      els.completedList.innerHTML = done.map(function (inv) { return buildHomeInvCard(inv, true); }).join('');
    } else {
      els.completedBlock.classList.add('hidden');
    }

    document.querySelectorAll('[data-open-inv]').forEach(function (card) {
      card.addEventListener('click', function () {
        openInventarioById(card.dataset.openInv);
      });
    });
  }

  function buildHomeInvCard(inv, isDone) {
    const total = Number(inv.totalItems || 0);
    const rev = Number(inv.itemsRevisados || 0);
    const pct = total > 0 ? Math.round((rev / total) * 100) : 0;

    return '<article class="home-card glass-card" data-open-inv="' + escapeHtml(inv.idInventario) + '">' +
      '<div class="home-card-top">' +
        '<div>' +
          '<h3 class="home-card-title">' + escapeHtml(inv.nombreProyecto) + '</h3>' +
          '<div class="home-card-meta">' + escapeHtml(formatDateDdMmYyyy(inv.fechaInventario)) + '</div>' +
        '</div>' +
        '<span class="status-tag ' + (isDone ? 'done' : 'live') + '">' + (isDone ? 'Finalizado' : 'En curso') + '</span>' +
      '</div>' +
      '<div class="home-progress-row">' +
        '<div class="mini-track"><div class="mini-fill ' + (isDone ? 'done' : '') + '" style="width:' + pct + '%"></div></div>' +
        '<span class="mini-pct">' + rev + ' / ' + total + '</span>' +
      '</div>' +
    '</article>';
  }

  // =========================================================
  // PROYECTOS INTUITIVOS
  // =========================================================
  function renderProjectsGrid() {
    if (state.proyectos.length === 0) {
      els.projectsGrid.innerHTML = '<div class="empty-state glass-card" style="grid-column:1/-1;">No hay proyectos creados todavía. Toca "+ Proyecto" para agregar el primero.</div>';
      return;
    }

    els.projectsGrid.innerHTML = state.proyectos.map(function (p) {
      const stagesHtml = (p.etapas || []).map(function (et) {
        return '<span class="stage-pill">' + escapeHtml(et) + '</span>';
      }).join('');

      return '<article class="home-card glass-card" data-edit-project="' + escapeHtml(p.idProyecto) + '">' +
        '<div class="home-card-top">' +
          '<div>' +
            '<h3 class="home-card-title">' + escapeHtml(p.nombre) + '</h3>' +
            (p.observaciones ? '<div class="home-card-meta">' + escapeHtml(p.observaciones) + '</div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="stage-pills-row">' + stagesHtml + '</div>' +
      '</article>';
    }).join('');

    els.projectsGrid.querySelectorAll('[data-edit-project]').forEach(function (card) {
      card.addEventListener('click', function () {
        const proy = state.proyectos.find(function (x) { return x.idProyecto === card.dataset.editProject; });
        if (proy) {
          state.returnToNewInvAfterProject = false;
          openProjectModal(proy, null);
        }
      });
    });
  }

  function populateProjectSelect() {
    const prev = els.selectProyecto.value;
    let html = '<option value="">Selecciona un proyecto...</option>';
    state.proyectos.forEach(function (p) {
      html += '<option value="' + escapeHtml(p.idProyecto) + '">' + escapeHtml(p.nombre) + '</option>';
    });
    els.selectProyecto.innerHTML = html;
    if (prev && state.proyectos.some(function (p) { return p.idProyecto === prev; })) {
      els.selectProyecto.value = prev;
    }
  }

  function openProjectModal(existingProject, txtHint) {
    if (existingProject) {
      els.modalProyectoTitle.textContent = 'Editar Proyecto';
      els.editProyectoId.value = existingProject.idProyecto;
      els.inputNombreProyecto.value = existingProject.nombre;
      els.inputObsProyecto.value = existingProject.observaciones || '';
      state.etapasFormProyecto = existingProject.etapas.length ? existingProject.etapas.slice() : ['E1'];
    } else {
      els.modalProyectoTitle.textContent = 'Nuevo Proyecto';
      els.editProyectoId.value = '';
      els.inputNombreProyecto.value = (txtHint && txtHint.proyectoSugerido) ? txtHint.proyectoSugerido : '';
      els.inputObsProyecto.value = '';
      state.etapasFormProyecto = (txtHint && txtHint.etapasDetectadas && txtHint.etapasDetectadas.length)
        ? txtHint.etapasDetectadas.slice()
        : ['E1'];
    }
    els.inputCustomStage.value = '';
    renderStageEditChips();
    openModal('modalProyecto');
  }

  function renderStageEditChips() {
    els.etapasChipsBox.innerHTML = state.etapasFormProyecto.map(function (et, idx) {
      return '<span class="stage-edit-chip">' + escapeHtml(et) +
        '<button type="button" data-rm-stage="' + idx + '" aria-label="Quitar">&times;</button></span>';
    }).join('');

    els.etapasChipsBox.querySelectorAll('[data-rm-stage]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (state.etapasFormProyecto.length <= 1) {
          showToast('El proyecto debe tener al menos una etapa.', 'error');
          return;
        }
        state.etapasFormProyecto.splice(Number(btn.dataset.rmStage), 1);
        renderStageEditChips();
      });
    });
  }

  function addNextAutoStage() {
    let max = 0;
    state.etapasFormProyecto.forEach(function (et) {
      const m = et.match(/^E(\d+)$/i);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    const next = 'E' + (max + 1);
    if (!state.etapasFormProyecto.includes(next)) {
      state.etapasFormProyecto.push(next);
      renderStageEditChips();
    }
  }

  function addCustomStage() {
    const val = els.inputCustomStage.value.trim().toUpperCase();
    if (!val) return;
    if (!state.etapasFormProyecto.includes(val)) {
      state.etapasFormProyecto.push(val);
      renderStageEditChips();
    }
    els.inputCustomStage.value = '';
  }

  async function handleSaveProjectSubmit(e) {
    e.preventDefault();
    const nombre = els.inputNombreProyecto.value.trim();
    if (!nombre) return;

    try {
      els.btnSaveProyecto.disabled = true;
      els.btnSaveProyecto.textContent = 'Guardando...';
      const res = await Api.saveProyecto({
        idProyecto: els.editProyectoId.value,
        nombre: nombre,
        etapas: state.etapasFormProyecto.slice(),
        observaciones: els.inputObsProyecto.value.trim()
      });

      await refreshInitialData();
      closeModal('modalProyecto');
      showToast('Proyecto guardado', 'success');

      if (state.returnToNewInvAfterProject) {
        state.returnToNewInvAfterProject = false;
        els.selectProyecto.value = res.proyecto.idProyecto;
        openModal('modalNuevoInventario');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      els.btnSaveProyecto.disabled = false;
      els.btnSaveProyecto.textContent = 'Guardar Proyecto';
    }
  }

  // =========================================================
  // CREACIÓN DE NUEVO INVENTARIO Y AUTO-IDENTIFICACIÓN DEL TXT
  // =========================================================
  function openNewInventoryModal() {
    ensureResponsable(function () {
      els.autoMatchedProjectHint.classList.add('hidden');
      openModal('modalNuevoInventario');
    });
  }

  async function handleTxtSelected() {
    const file = els.inputTxtFile.files && els.inputTxtFile.files[0];
    state.parsedTxtCache = null;
    els.autoMatchedProjectHint.classList.add('hidden');

    if (!file) {
      els.txtDropzoneText.textContent = 'Toca para seleccionar el archivo .txt';
      els.txtParsedPills.classList.add('hidden');
      return;
    }

    try {
      const res = await TxtParser.readAndParseTxtFile(file);
      state.parsedTxtCache = {
        fileName: file.name,
        rawText: res.rawText,
        parsed: res.parsed
      };

      els.txtDropzoneText.textContent = file.name;
      els.txtParsedPills.innerHTML =
        '<span class="info-pill">' + res.parsed.totalValid + ' ítems</span>' +
        '<span class="info-pill">Etapas en TXT: ' + escapeHtml(res.parsed.etapasDetectadas.join(' · ') || 'General') + '</span>' +
        '<span class="info-pill">' + res.parsed.discarded90s + ' fam. 90s omitidas</span>';
      els.txtParsedPills.classList.remove('hidden');

      // Identificación automática del proyecto sin importar si trae menos o más etapas
      const matched = TxtParser.matchExistingProject(res.parsed, state.proyectos);
      if (matched) {
        els.selectProyecto.value = matched.idProyecto;
        els.autoMatchedProjectHint.textContent = '✓ Proyecto identificado automáticamente desde el TXT';
        els.autoMatchedProjectHint.classList.remove('hidden');
      } else if (res.parsed.proyectoSugerido) {
        els.autoMatchedProjectHint.textContent = 'Proyecto en TXT: "' + res.parsed.proyectoSugerido + '" (pulsa "+ Crear proyecto" si es nuevo)';
        els.autoMatchedProjectHint.classList.remove('hidden');
      }
    } catch (err) {
      showToast('Archivo TXT inválido: ' + err.message, 'error');
    }
  }

  async function handleCreateInventarioSubmit(e) {
    e.preventDefault();
    const responsable = getResponsable();
    if (!responsable) {
      openResponsableModal(null);
      return;
    }

    const proy = state.proyectos.find(function (p) { return p.idProyecto === els.selectProyecto.value; });
    if (!proy) {
      showToast('Selecciona o crea un proyecto.', 'error');
      return;
    }
    if (!state.parsedTxtCache || state.parsedTxtCache.parsed.totalValid === 0) {
      showToast('Selecciona un archivo TXT válido.', 'error');
      return;
    }

    try {
      els.btnSubmitNuevoInv.disabled = true;
      els.btnSubmitNuevoInv.textContent = 'Creando inventario...';

      const res = await Api.createInventario({
        idProyecto: proy.idProyecto,
        nombreProyecto: proy.nombre,
        fechaInventario: els.inputFechaInv.value,
        responsable: responsable,
        txtFileName: state.parsedTxtCache.fileName,
        txtRawContent: state.parsedTxtCache.rawText,
        items: state.parsedTxtCache.parsed.items
      });

      closeModal('modalNuevoInventario');
      els.formNuevoInventario.reset();
      initDefaultDate();
      els.txtDropzoneText.textContent = 'Toca para seleccionar el archivo .txt';
      els.txtParsedPills.classList.add('hidden');
      els.autoMatchedProjectHint.classList.add('hidden');
      state.parsedTxtCache = null;

      await refreshInitialData();
      await openInventarioById(res.idInventario);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      els.btnSubmitNuevoInv.disabled = false;
      els.btnSubmitNuevoInv.textContent = 'Iniciar Inventario';
    }
  }

  // =========================================================
  // MOTOR DE SINCRONIZACIÓN AUTOMÁTICA EN SEGUNDO PLANO
  // =========================================================
  function setSyncPillState(text, mode) {
    els.syncStatusPill.textContent = text;
    els.syncStatusPill.className = 'sync-pill' + (mode ? ' ' + mode : '');
  }

  function markItemChanged() {
    if (!state.activeInventario || isReadOnly()) return;
    state.editVersion++;
    Api.saveLocalDraft(state.activeInventario.idInventario, state.activeItems);
    renderConteoProgress();
    setSyncPillState('Guardando...', 'syncing');

    clearTimeout(state.syncTimer);
    state.syncTimer = setTimeout(function () {
      runBackgroundSync();
    }, 1500);
  }

  async function flushSyncNow() {
    if (isReadOnly()) return;
    clearTimeout(state.syncTimer);
    if (state.editVersion > state.syncedVersion) {
      await runBackgroundSync();
    }
  }

  async function runBackgroundSync() {
    if (!state.activeInventario || isReadOnly()) return;
    if (state.isSyncing) return;
    if (state.editVersion === state.syncedVersion) {
      setSyncPillState('Sincronizado', '');
      return;
    }

    state.isSyncing = true;
    const versionToSync = state.editVersion;
    const invId = state.activeInventario.idInventario;
    const responsable = getResponsable() || state.activeInventario.responsable || 'Usuario';

    try {
      setSyncPillState('Guardando...', 'syncing');
      const res = await Api.saveAvance({
        idInventario: invId,
        responsable: responsable,
        items: state.activeItems
      });

      state.syncedVersion = Math.max(state.syncedVersion, versionToSync);

      const homeEntry = state.inventarios.find(function (i) { return i.idInventario === invId; });
      if (homeEntry) {
        homeEntry.totalItems = res.totalItems;
        homeEntry.itemsRevisados = res.itemsRevisados;
        renderHomeInventarios();
      }

      if (state.editVersion === state.syncedVersion) {
        Api.clearLocalDraft(invId);
        setSyncPillState('Sincronizado', '');
      }
    } catch (err) {
      setSyncPillState('Guardado local', 'error');
    } finally {
      state.isSyncing = false;
      if (state.editVersion > state.syncedVersion && !isReadOnly()) {
        clearTimeout(state.syncTimer);
        state.syncTimer = setTimeout(runBackgroundSync, 1200);
      }
    }
  }

  // =========================================================
  // VISTA DE CONTEO / VISUALIZACIÓN
  // =========================================================
  async function openInventarioById(idInventario) {
    try {
      showToast('Abriendo inventario...', '');
      const res = await Api.getInventario(idInventario);
      state.activeInventario = res.inventario;
      state.activeItems = (res.items || []).map(function (it) {
        it.noContable = Boolean(it.noContable || it.estadoItem === 'NO_CONTABLE');
        it.tieneVencimiento = Boolean(it.tieneVencimiento || it.fechaVencimiento);
        it.fechaVencimiento = it.fechaVencimiento ? String(it.fechaVencimiento).substring(0, 10) : '';
        return it;
      });
      state.activeFotos = res.fotos || [];
      state.editVersion = 0;
      state.syncedVersion = 0;

      if (isReadOnly()) {
        Api.clearLocalDraft(idInventario);
        setSyncPillState('Finalizado · Solo lectura', 'readonly');
      } else {
        const draft = Api.getLocalDraft(idInventario);
        if (draft && Array.isArray(draft.items) && draft.items.length > 0 && Api.isRemoteMode()) {
          state.activeItems = draft.items;
          state.editVersion = 1;
          setTimeout(runBackgroundSync, 800);
        } else {
          setSyncPillState('Sincronizado', '');
        }
      }

      els.desktopNavConteo.disabled = false;
      els.dockBtnConteo.disabled = false;
      els.desktopActiveDot.classList.remove('hidden');
      els.dockActiveDot.classList.remove('hidden');

      buildFilterOptionsForActiveInv();
      resetFilters();
      renderConteoHeader();
      renderConteoProgress();
      renderItemsView();
      switchView('viewConteo');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderConteoHeader() {
    const inv = state.activeInventario;
    if (!inv) return;
    const readOnly = isReadOnly();

    els.activeInvProject.textContent = inv.nombreProyecto;
    els.activeInvDate.textContent = formatDateDdMmYyyy(inv.fechaInventario);
    els.generalPhotosCount.textContent = String(state.activeFotos.length);

    els.btnOpenExtraItem.classList.toggle('hidden', readOnly);
    els.btnFinishPdf.classList.toggle('hidden', readOnly);
    if (readOnly) {
      setSyncPillState('Finalizado · Solo lectura', 'readonly');
    }
  }

  function renderConteoProgress() {
    const total = state.activeItems.length;
    let revisados = 0;
    state.activeItems.forEach(function (it) {
      if (it.estadoItem !== 'PENDIENTE') revisados++;
    });
    const pct = total > 0 ? Math.round((revisados / total) * 100) : 0;
    els.activeProgressCompact.textContent = revisados + ' / ' + total + ' (' + pct + '%)';
    els.slimProgressFill.style.width = pct + '%';
  }

  function buildFilterOptionsForActiveInv() {
    const etapasSet = new Set();
    const famMap = new Map();

    state.activeItems.forEach(function (it) {
      if (it.etapa) etapasSet.add(it.etapa);
      if (it.familiaCod) {
        famMap.set(it.familiaCod, it.familiaDesc ? (it.familiaCod + ' - ' + it.familiaDesc) : it.familiaCod);
      }
    });

    const etapas = Array.from(etapasSet).sort();
    if (etapas.length <= 1) {
      els.popoverEtapasGroup.classList.add('hidden');
    } else {
      els.popoverEtapasGroup.classList.remove('hidden');
      let etHtml = '<button type="button" class="pill-opt active" data-etapa="">Todas</button>';
      etapas.forEach(function (et) {
        etHtml += '<button type="button" class="pill-opt" data-etapa="' + escapeHtml(et) + '">' + escapeHtml(et) + '</button>';
      });
      els.filterEtapaPills.innerHTML = etHtml;
    }

    let famHtml = '<option value="">Todas las familias</option>';
    Array.from(famMap.entries())
      .sort(function (a, b) { return a[0].localeCompare(b[0]); })
      .forEach(function (entry) {
        famHtml += '<option value="' + escapeHtml(entry[0]) + '">' + escapeHtml(entry[1]) + '</option>';
      });
    els.filterFamiliaSelect.innerHTML = famHtml;
  }

  function resetFilters() {
    state.filters.query = '';
    state.filters.scope = 'ALL';
    state.filters.etapa = '';
    state.filters.estado = '';
    state.filters.familia = '';
    els.omniSearchInput.value = '';
    els.btnClearSearchText.classList.add('hidden');
    els.filterFamiliaSelect.value = '';
    updateFilterUiState();
  }

  function updateFilterUiState() {
    els.searchScopePills.querySelectorAll('[data-scope]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.scope === state.filters.scope);
    });
    els.filterEtapaPills.querySelectorAll('[data-etapa]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.etapa === state.filters.etapa);
    });
    els.filterEstadoPills.querySelectorAll('[data-estado]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.estado === state.filters.estado);
    });
    els.filterFamiliaSelect.value = state.filters.familia;

    let activeCount = 0;
    const chips = [];

    if (state.filters.scope !== 'ALL') {
      activeCount++;
      chips.push({ key: 'scope', label: 'En: ' + (state.filters.scope === 'CODIGO' ? 'Código' : 'Descripción') });
    }
    if (state.filters.etapa) {
      activeCount++;
      chips.push({ key: 'etapa', label: 'Etapa ' + state.filters.etapa });
    }
    if (state.filters.estado) {
      activeCount++;
      const mapEst = {
        PENDIENTE: 'Pendientes',
        CONFORME: 'Conformes',
        DIFERENCIA: 'Con diferencia',
        NO_CONTABLE: 'No contables',
        SIN_REQ: 'Incompletos'
      };
      chips.push({ key: 'estado', label: mapEst[state.filters.estado] || state.filters.estado });
    }
    if (state.filters.familia) {
      activeCount++;
      chips.push({ key: 'familia', label: 'Fam. ' + state.filters.familia });
    }

    els.activeFilterCountBadge.textContent = String(activeCount);
    els.activeFilterCountBadge.classList.toggle('hidden', activeCount === 0);

    if (chips.length === 0) {
      els.activeFilterChips.classList.add('hidden');
      els.activeFilterChips.innerHTML = '';
    } else {
      els.activeFilterChips.classList.remove('hidden');
      els.activeFilterChips.innerHTML = chips.map(function (c) {
        return '<span class="active-chip">' + escapeHtml(c.label) +
          '<button type="button" data-clear-chip="' + c.key + '">&times;</button></span>';
      }).join('');

      els.activeFilterChips.querySelectorAll('[data-clear-chip]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const k = btn.dataset.clearChip;
          if (k === 'scope') state.filters.scope = 'ALL';
          else state.filters[k] = '';
          updateFilterUiState();
          renderItemsView();
        });
      });
    }
  }

  function getFilteredItems() {
    const q = state.filters.query.trim().toLowerCase();
    const scope = state.filters.scope;
    const et = state.filters.etapa;
    const est = state.filters.estado;
    const fam = state.filters.familia;

    return state.activeItems.filter(function (it) {
      if (q) {
        const cod = String(it.codigo || '').toLowerCase();
        const desc = String(it.descripcion || '').toLowerCase();
        if (scope === 'CODIGO' && cod.indexOf(q) < 0) return false;
        if (scope === 'DESCRIPCION' && desc.indexOf(q) < 0) return false;
        if (scope === 'ALL' && cod.indexOf(q) < 0 && desc.indexOf(q) < 0) return false;
      }
      if (et && String(it.etapa || '') !== et) return false;
      if (fam && String(it.familiaCod || '') !== fam) return false;
      if (est) {
        if (est === 'SIN_REQ') {
          if (!getMissingRequirement(it)) return false;
        } else if (it.estadoItem !== est) {
          return false;
        }
      }
      return true;
    });
  }

  function getQtyDisplayInfo(it) {
    const missing = getMissingRequirement(it);
    const dispStr = formatNumber(it.disponible) + ' ' + it.un;
    const expiredSuffix = isItemExpired(it)
      ? (' · Vencido el ' + formatDateDdMmYyyy(it.fechaVencimiento))
      : '';

    if (it.noContable || it.estadoItem === 'NO_CONTABLE') {
      return {
        text: 'No contable',
        cls: missing ? 'st-alert' : 'st-nc',
        statusNote: (missing ? 'Falta requisito obligatorio' : (it.observacion || 'No contable')) + expiredSuffix
      };
    }

    if (it.conforme || it.estadoItem === 'CONFORME') {
      return {
        text: '✔ ' + dispStr,
        cls: missing ? 'st-alert' : 'st-ok',
        statusNote: (missing === 'FECHA_VENC' ? 'Selecciona fecha de vencimiento' : (it.observacion || 'Conforme')) + expiredSuffix
      };
    }

    if (it.estadoItem === 'DIFERENCIA') {
      const cantStr = formatNumber(it.cantidad);
      const d = Number(it.diferencia || 0);
      const difLabel = d < 0
        ? (formatNumber(Math.abs(d)) + ' Faltante(s)')
        : (formatNumber(d) + ' Sobrante(s)');
      return {
        text: cantStr + ' / ' + dispStr,
        cls: missing ? 'st-alert' : 'st-diff',
        statusNote: (missing ? ('Falta dato (' + difLabel + ')') : (difLabel + (it.observacion ? ' · ' + it.observacion : ''))) + expiredSuffix
      };
    }

    return {
      text: dispStr,
      cls: missing ? 'st-alert' : '',
      statusNote: 'Pendiente' + expiredSuffix
    };
  }

  function buildCheckButtonHtml(it) {
    const isChecked = Boolean(it.conforme);
    const ro = isReadOnly();
    return '<button type="button" class="quick-check-btn ' + (isChecked ? 'checked' : '') + '" ' +
      'data-quick-check="' + it.filaIdx + '" ' + (ro ? 'disabled' : '') + ' title="' + (ro ? 'Solo lectura' : 'Marcar conforme') + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6">' +
        '<polyline points="20 6 9 17 4 12"/>' +
      '</svg>' +
    '</button>';
  }

  function renderItemsView() {
    const filtered = getFilteredItems();
    els.resultsCounterText.textContent = filtered.length + ' de ' + state.activeItems.length + ' ítems';

    if (filtered.length === 0) {
      els.mobileCardsContainer.innerHTML = '<div class="empty-state glass-card">Sin resultados para este filtro.</div>';
      els.desktopTableBody.innerHTML = '<tr><td colspan="5" class="empty-state">Sin resultados para este filtro.</td></tr>';
      return;
    }

    const cardsHtml = filtered.map(function (it) {
      const qInfo = getQtyDisplayInfo(it);
      const expDot = isItemExpired(it) ? '<span class="exp-mini-tag">Vencido</span>' : '';
      return '<div class="item-card glass-card" data-item-idx="' + it.filaIdx + '">' +
        '<div class="item-card-main">' +
          '<p class="item-card-desc">' + escapeHtml(it.descripcion) + '</p>' +
          '<div class="item-card-sub">' +
            '<span class="mono-code">' + escapeHtml(it.codigo) + '</span>' +
            (it.etapa ? '<span class="mini-stage">' + escapeHtml(it.etapa) + '</span>' : '') +
            expDot +
          '</div>' +
        '</div>' +
        '<div class="item-card-right">' +
          '<span class="qty-pill ' + qInfo.cls + '">' + escapeHtml(qInfo.text) + '</span>' +
          buildCheckButtonHtml(it) +
        '</div>' +
      '</div>';
    });
    els.mobileCardsContainer.innerHTML = cardsHtml.join('');

    const rowsHtml = filtered.map(function (it) {
      const qInfo = getQtyDisplayInfo(it);
      return '<tr data-item-idx="' + it.filaIdx + '">' +
        '<td><span class="mono-code">' + escapeHtml(it.codigo) + '</span> ' +
          (it.etapa ? '<span class="mini-stage">' + escapeHtml(it.etapa) + '</span>' : '') +
        '</td>' +
        '<td><strong>' + escapeHtml(it.descripcion) + '</strong></td>' +
        '<td class="td-right"><span class="qty-pill ' + qInfo.cls + '">' + escapeHtml(qInfo.text) + '</span></td>' +
        '<td><div class="table-obs-note">' + escapeHtml(qInfo.statusNote) + '</div></td>' +
        '<td class="td-center">' + buildCheckButtonHtml(it) + '</td>' +
      '</tr>';
    });
    els.desktopTableBody.innerHTML = rowsHtml.join('');
  }

  function findItemByIdx(filaIdx) {
    const n = Number(filaIdx);
    return state.activeItems.find(function (x) { return Number(x.filaIdx) === n; });
  }

  function handleItemListClick(e) {
    const checkBtn = e.target.closest('[data-quick-check]');
    if (checkBtn) {
      e.stopPropagation();
      if (isReadOnly()) return;
      const idx = checkBtn.dataset.quickCheck;
      ensureResponsable(function () {
        toggleQuickConforme(idx);
      });
      return;
    }

    const holder = e.target.closest('[data-item-idx]');
    if (holder) {
      const idx = Number(holder.dataset.itemIdx);
      if (isReadOnly()) {
        openItemDetailSheet(idx);
      } else {
        ensureResponsable(function () {
          openItemDetailSheet(idx);
        });
      }
    }
  }

  function toggleQuickConforme(filaIdx) {
    if (isReadOnly()) return;
    const item = findItemByIdx(filaIdx);
    if (!item) return;

    if (item.conforme) {
      item.conforme = false;
      item.cantidad = '';
      item.diferencia = '';
      item.estadoItem = 'PENDIENTE';
    } else {
      item.conforme = true;
      item.noContable = false;
      item.cantidad = item.disponible;
      item.diferencia = 0;
      item.estadoItem = 'CONFORME';
    }

    refreshSingleItemDom(item);
    markItemChanged();
  }

  function refreshSingleItemDom(item) {
    const qInfo = getQtyDisplayInfo(item);

    const card = els.mobileCardsContainer.querySelector('[data-item-idx="' + item.filaIdx + '"]');
    if (card) {
      const pill = card.querySelector('.qty-pill');
      const chk = card.querySelector('.quick-check-btn');
      const sub = card.querySelector('.item-card-sub');
      if (pill) {
        pill.className = 'qty-pill ' + qInfo.cls;
        pill.textContent = qInfo.text;
      }
      if (chk) chk.classList.toggle('checked', Boolean(item.conforme));
      if (sub) {
        const existingExp = sub.querySelector('.exp-mini-tag');
        if (isItemExpired(item) && !existingExp) {
          sub.insertAdjacentHTML('beforeend', '<span class="exp-mini-tag">Vencido</span>');
        } else if (!isItemExpired(item) && existingExp) {
          existingExp.remove();
        }
      }
    }

    const row = els.desktopTableBody.querySelector('[data-item-idx="' + item.filaIdx + '"]');
    if (row) {
      const pill = row.querySelector('.qty-pill');
      const note = row.querySelector('.table-obs-note');
      const chk = row.querySelector('.quick-check-btn');
      if (pill) {
        pill.className = 'qty-pill ' + qInfo.cls;
        pill.textContent = qInfo.text;
      }
      if (note) note.textContent = qInfo.statusNote;
      if (chk) chk.classList.toggle('checked', Boolean(item.conforme));
    }
  }

  // =========================================================
  // FICHA DESLIZABLE DEL ÍTEM (CON VENCIMIENTO Y SOLO LECTURA)
  // =========================================================
  function openItemDetailSheet(filaIdx) {
    const item = findItemByIdx(filaIdx);
    if (!item) return;
    state.detailFilaIdx = Number(item.filaIdx);

    if (item.noContable || item.estadoItem === 'NO_CONTABLE') {
      state.detailMode = 'NO_CONTABLE';
    } else if (item.conforme) {
      state.detailMode = 'CONFORME';
    } else {
      state.detailMode = 'CONTAR';
    }

    populateDetailModal(item);
    openModal('modalItemDetail');
  }

  function populateDetailModal(item) {
    const list = getFilteredItems();
    const pos = list.findIndex(function (x) { return Number(x.filaIdx) === Number(item.filaIdx); });
    els.detailPositionText.textContent = pos >= 0
      ? ('Ítem ' + (pos + 1) + ' de ' + list.length)
      : ('Ítem #' + item.filaIdx);

    els.btnPrevItem.disabled = pos <= 0;
    els.btnNextItem.disabled = pos < 0 || pos >= list.length - 1;

    els.detailCodigoPill.textContent = item.codigo;
    els.detailEtapaPill.textContent = item.etapa || 'General';
    els.detailDispPill.textContent = 'Disponible: ' + formatNumber(item.disponible) + ' ' + item.un;
    els.detailDescripcion.textContent = item.descripcion;
    els.detailFamilia.textContent = item.familiaCod ? (item.familiaCod + ' · ' + item.familiaDesc) : '';

    els.detailInputObs.value = item.observacion || '';
    if (item.conforme) {
      els.detailInputCantidad.value = item.disponible;
    } else {
      els.detailInputCantidad.value = (item.cantidad !== '' && item.cantidad !== null && item.cantidad !== undefined)
        ? item.cantidad
        : '';
    }

    els.detailCheckVencimiento.checked = Boolean(item.tieneVencimiento);
    els.detailInputVencimiento.value = item.fechaVencimiento || '';

    syncDetailControlsVisual(item);
    renderDetailItemPhotos(item);
  }

  function setDetailMode(mode) {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;
    state.detailMode = mode;

    if (mode === 'CONFORME') {
      item.conforme = true;
      item.noContable = false;
      item.cantidad = item.disponible;
      item.diferencia = 0;
      item.estadoItem = 'CONFORME';
      els.detailInputCantidad.value = item.disponible;
    } else if (mode === 'NO_CONTABLE') {
      item.noContable = true;
      item.conforme = false;
      item.cantidad = '';
      item.diferencia = '';
      item.estadoItem = 'NO_CONTABLE';
      els.detailInputCantidad.value = '';
      if (!els.detailInputObs.value.trim()) {
        els.detailInputObs.focus();
      }
    } else {
      item.conforme = false;
      item.noContable = false;
      if (item.cantidad === item.disponible) {
        item.cantidad = '';
        item.diferencia = '';
        item.estadoItem = 'PENDIENTE';
        els.detailInputCantidad.value = '';
      }
      setTimeout(function () { els.detailInputCantidad.focus(); }, 40);
    }

    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged();
  }

  function handleDetailCantidadInput() {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item || item.noContable) return;

    item.conforme = false;
    state.detailMode = 'CONTAR';
    const raw = els.detailInputCantidad.value.trim();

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

    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged();
  }

  function handleDetailObsInput() {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;
    item.observacion = els.detailInputObs.value;
    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged();
  }

  function handleDetailVencCheckChange() {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;

    item.tieneVencimiento = els.detailCheckVencimiento.checked;
    if (!item.tieneVencimiento) {
      item.fechaVencimiento = '';
      els.detailInputVencimiento.value = '';
    } else {
      setTimeout(function () { els.detailInputVencimiento.focus(); }, 40);
    }

    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged();
  }

  function handleDetailVencDateChange() {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;

    item.fechaVencimiento = els.detailInputVencimiento.value;
    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged();
  }

  function syncDetailControlsVisual(item) {
    const ro = isReadOnly();

    els.btnModeConforme.className = 'mode-btn' + (state.detailMode === 'CONFORME' ? ' active-ok' : '');
    els.btnModeContar.className = 'mode-btn' + (state.detailMode === 'CONTAR' ? ' active-diff' : '');
    els.btnModeNoContable.className = 'mode-btn' + (state.detailMode === 'NO_CONTABLE' ? ' active-nc' : '');

    els.btnModeConforme.disabled = ro;
    els.btnModeContar.disabled = ro;
    els.btnModeNoContable.disabled = ro;
    els.detailInputObs.disabled = ro;
    els.detailCheckVencimiento.disabled = ro;
    els.detailInputVencimiento.disabled = ro;
    els.detailPhotoActionsWrap.classList.toggle('hidden', ro);

    if (state.detailMode === 'NO_CONTABLE') {
      els.detailCantidadBlock.classList.add('hidden');
    } else {
      els.detailCantidadBlock.classList.remove('hidden');
      els.detailInputCantidad.disabled = ro || (state.detailMode === 'CONFORME');
    }

    if (item.conforme) {
      els.detailDiffBadge.textContent = 'Cantidad exacta';
      els.detailDiffBadge.className = 'diff-chip ok';
    } else if (item.diferencia !== '' && item.diferencia !== null && !isNaN(Number(item.diferencia))) {
      const d = Number(item.diferencia);
      if (d === 0) {
        els.detailDiffBadge.textContent = 'Sin diferencia';
        els.detailDiffBadge.className = 'diff-chip ok';
      } else if (d < 0) {
        els.detailDiffBadge.textContent = formatNumber(Math.abs(d)) + ' Faltante(s)';
        els.detailDiffBadge.className = 'diff-chip neg';
      } else {
        els.detailDiffBadge.textContent = formatNumber(d) + ' Sobrante(s)';
        els.detailDiffBadge.className = 'diff-chip pos';
      }
    } else {
      els.detailDiffBadge.textContent = '';
    }

    // Visualización de Fecha de vencimiento
    els.detailVencimientoWrap.classList.toggle('hidden', !item.tieneVencimiento);
    if (isItemExpired(item)) {
      els.detailExpiredBadge.textContent = 'Producto vencido el ' + formatDateDdMmYyyy(item.fechaVencimiento);
      els.detailExpiredBadge.classList.remove('hidden');
    } else {
      els.detailExpiredBadge.classList.add('hidden');
    }

    const missing = getMissingRequirement(item);
    els.detailObsReqTag.classList.toggle('hidden', ro || !(missing === 'OBS' || missing === 'OBS_Y_FOTO'));
    els.detailFotoReqTag.classList.toggle('hidden', ro || !(missing === 'FOTO' || missing === 'OBS_Y_FOTO'));
    els.detailVencReqTag.classList.toggle('hidden', ro || missing !== 'FECHA_VENC');
  }

  function navigateDetailItem(direction) {
    const list = getFilteredItems();
    const pos = list.findIndex(function (x) { return Number(x.filaIdx) === Number(state.detailFilaIdx); });
    const nextIdx = pos + direction;
    if (nextIdx >= 0 && nextIdx < list.length) {
      openItemDetailSheet(list[nextIdx].filaIdx);
    }
  }

  // =========================================================
  // REGISTRO FOTOGRÁFICO (POR ÍTEM Y GENERAL)
  // =========================================================
  async function uploadPhotosForCurrentItem(files) {
    if (isReadOnly()) return;
    if (!files || files.length === 0 || !state.activeInventario) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;

    const responsable = getResponsable() || 'Usuario';
    try {
      els.lblItemCamBtn.textContent = 'Subiendo...';
      for (let i = 0; i < files.length; i++) {
        const comp = await Api.compressImageFile(files[i]);
        const res = await Api.uploadFoto({
          idInventario: state.activeInventario.idInventario,
          filaIdx: item.filaIdx,
          etapa: item.etapa,
          codigoItem: item.codigo,
          descripcionFoto: item.observacion || item.descripcion,
          responsable: responsable,
          mimeType: comp.mimeType,
          base64Data: comp.base64Data
        });
        if (res.foto) state.activeFotos.push(res.foto);
        item.fotosCount = Number(item.fotosCount || 0) + 1;
      }

      els.generalPhotosCount.textContent = String(state.activeFotos.length);
      renderDetailItemPhotos(item);
      syncDetailControlsVisual(item);
      refreshSingleItemDom(item);
      markItemChanged();
      showToast('Foto guardada', 'success');
    } catch (err) {
      showToast('Error al subir foto: ' + err.message, 'error');
    } finally {
      els.lblItemCamBtn.textContent = 'Cámara';
    }
  }

  function renderDetailItemPhotos(item) {
    const itemPhotos = state.activeFotos.filter(function (f) {
      return f.codigoItem === item.codigo && (!f.etapa || f.etapa === item.etapa);
    });

    if (itemPhotos.length === 0) {
      els.detailItemPhotosList.innerHTML = item.fotosCount > 0
        ? '<span class="photo-chip">' + item.fotosCount + ' foto(s) registrada(s)</span>'
        : '';
      return;
    }

    els.detailItemPhotosList.innerHTML = itemPhotos.map(function (f, i) {
      return '<span class="photo-chip">Foto ' + (i + 1) + '</span>';
    }).join('');
  }

  async function uploadGeneralPhotos(files) {
    if (isReadOnly()) return;
    if (!files || files.length === 0 || !state.activeInventario) return;
    const responsable = getResponsable() || 'Usuario';
    const desc = els.genFotoDesc.value.trim();

    try {
      els.lblGenCamBtn.textContent = 'Subiendo...';
      for (let i = 0; i < files.length; i++) {
        const comp = await Api.compressImageFile(files[i]);
        const res = await Api.uploadFoto({
          idInventario: state.activeInventario.idInventario,
          filaIdx: '',
          etapa: state.filters.etapa || '',
          codigoItem: '',
          descripcionFoto: desc || 'Registro general',
          responsable: responsable,
          mimeType: comp.mimeType,
          base64Data: comp.base64Data
        });
        if (res.foto) state.activeFotos.push(res.foto);
      }

      els.genFotoDesc.value = '';
      els.generalPhotosCount.textContent = String(state.activeFotos.length);
      renderGeneralPhotosList();
      showToast('Foto guardada en Registro Fotográfico', 'success');
    } catch (err) {
      showToast('Error al subir foto: ' + err.message, 'error');
    } finally {
      els.lblGenCamBtn.textContent = 'Tomar foto';
    }
  }

  function renderGeneralPhotosList() {
    if (state.activeFotos.length === 0) {
      els.generalPhotosGallery.innerHTML = '<p class="muted-xs" style="text-align:center;padding:14px;">Aún no hay fotos en este inventario.</p>';
      return;
    }

    els.generalPhotosGallery.innerHTML = state.activeFotos.slice().reverse().map(function (f) {
      return '<div class="item-card glass-card" style="padding:10px 12px;cursor:default;">' +
        '<div class="item-card-main">' +
          '<p class="item-card-desc">' + escapeHtml(f.descripcionFoto || f.nombreArchivo) + '</p>' +
          '<div class="item-card-sub">' +
            '<span>' + escapeHtml(f.codigoItem ? ('Ítem ' + f.codigoItem) : 'General') + '</span>' +
            (f.etapa ? '<span class="mini-stage">' + escapeHtml(f.etapa) + '</span>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  // =========================================================
  // ÍTEM EXTRA Y GENERACIÓN DE PDF EN GOOGLE DRIVE
  // =========================================================
  function openExtraItemModal() {
    if (isReadOnly()) return;
    ensureResponsable(function () {
      els.formItemExtra.reset();
      els.extraEtapa.value = state.filters.etapa || (state.activeItems[0] && state.activeItems[0].etapa) || 'E1';
      els.extraUn.value = 'UN';
      openModal('modalItemExtra');
    });
  }

  function handleAddExtraItemSubmit(e) {
    e.preventDefault();
    if (isReadOnly()) return;

    const maxIdx = state.activeItems.reduce(function (acc, it) {
      return Math.max(acc, Number(it.filaIdx || 0));
    }, 0);
    const cant = parseFloat(els.extraCantidad.value);

    const nuevo = {
      filaIdx: maxIdx + 1,
      etapa: els.extraEtapa.value.trim().toUpperCase() || 'General',
      uniNegocio: 'EXTRA',
      descUnidadNeg: state.activeInventario ? state.activeInventario.nombreProyecto : '',
      codigo: els.extraCodigo.value.trim() || ('EXTRA-' + (maxIdx + 1)),
      descripcion: els.extraDescripcion.value.trim(),
      un: els.extraUn.value.trim().toUpperCase() || 'UN',
      disponible: 0,
      familiaCod: '00',
      familiaDesc: 'ADICIONAL EN BODEGA',
      conforme: false,
      noContable: false,
      estadoItem: 'DIFERENCIA',
      cantidad: isNaN(cant) ? 0 : cant,
      diferencia: isNaN(cant) ? 0 : cant,
      observacion: els.extraObservacion.value.trim(),
      fotosCount: 0,
      esExtra: true,
      tieneVencimiento: false,
      fechaVencimiento: ''
    };

    state.activeItems.unshift(nuevo);
    closeModal('modalItemExtra');
    buildFilterOptionsForActiveInv();
    renderItemsView();
    markItemChanged();
    showToast('Ítem extra agregado', 'success');
  }

  async function handleFinishPdfClick() {
    if (!state.activeInventario || isReadOnly()) return;

    ensureResponsable(async function (responsable) {
      // 1. Verificar ítems incompletos (diferencias sin obs, no contables sin obs/foto, o check vencimiento sin fecha)
      const incompletos = state.activeItems.filter(function (it) {
        return Boolean(getMissingRequirement(it));
      });

      if (incompletos.length > 0) {
        resetFilters();
        state.filters.estado = 'SIN_REQ';
        updateFilterUiState();
        renderItemsView();
        showToast('Completa los datos pendientes en ' + incompletos.length + ' ítem(s) resaltado(s).', 'error');
        return;
      }

      // 2. Mensaje de advertencia si aún faltan elementos por contar
      const pendientes = state.activeItems.filter(function (it) { return it.estadoItem === 'PENDIENTE'; });
      if (pendientes.length > 0) {
        const ok = confirm('Atención: Faltan ' + pendientes.length + ' elemento(s) por revisar.\n¿Deseas finalizar el inventario y generar el PDF de todas formas?');
        if (!ok) return;
      }

      try {
        els.btnFinishPdf.disabled = true;
        setSyncPillState('Generando PDF...', 'syncing');

        await Api.generarPdf({
          idInventario: state.activeInventario.idInventario,
          responsable: responsable,
          items: state.activeItems
        });

        state.syncedVersion = state.editVersion;
        state.activeInventario.estado = 'Finalizado';

        renderConteoHeader();
        renderItemsView();
        await refreshInitialData();
        showToast('Inventario finalizado y PDF guardado en Google Drive.', 'success');
      } catch (err) {
        setSyncPillState('Error PDF', 'error');
        showToast(err.message, 'error');
      } finally {
        els.btnFinishPdf.disabled = false;
      }
    });
  }
})();
