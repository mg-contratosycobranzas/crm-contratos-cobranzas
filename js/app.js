/* CRM Contratos y Cobranzas — Grupo MG · interfaz */
(function () {
  'use strict';
  const { STAGES, STAGE, FIELDS, JEFATURA, derive, milestones, fdate, pd, iso, today, diff, num } = CRM;
  const LS = 'crm-mg-v1';
  const FIELD_LABEL = { ...CRM.FIELD_LABEL, resolucion: 'Resolución o carta', usuario_alta: 'Alta de usuario', usuario_baja: 'Baja de usuario', permiso: 'Permiso', evolta: 'Estado de cuenta Evolta', unir_proyectos: 'Unión de proyectos', carga_excel: 'Carga masiva desde Excel', sync_evolta: 'Actualización desde Evolta', cliente_baja: 'Cliente eliminado', devolucion: 'Devolución', minuta: 'Minuta Evolta', clausula: 'Cláusula adicional', nkb: 'Cotejo Notaría y Kardex/Banco', cotejo_nkb: 'Cotejo Notaría y Kardex/Banco', cotejo_cf: 'Cotejo Carta Fianza', paso_manual: 'Paso marcado a mano (excepción)', constancia: 'Constancia de cierre', cierre: 'Cierre de etapa', ingreso: 'V°B° de ingreso del cliente', acta: 'Acta de entrega', cargo: 'Cargo de entrega de documentos', carta_notarial: 'Carta notarial de resolución', usuario_nombre: 'Cambio de nombre de usuario', for_bfPor: 'Bien futuro: registrado por' };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => (n == null || n === '') ? '—' : 'S/ ' + Number(n).toLocaleString('es-PE', { maximumFractionDigits: 0 });
  const colVar = (k) => `var(--c-${k})`;

  const CL = window.CLOUD || { enabled: false };
  let S, D = new Map();
  /* ---- estado de la nube ---- */
  let cloudState = 'boot', denyMsg = '', unsub = null, metaLoaded = false, opsLoaded = false, metaMissing = false, lastMeta = '', me = '', authEmail = '';
  const pendingOps = {}, cloudIds = new Set(), cloudSeg = new Set(), cloudLog = new Set();
  const emptyState = () => ({ version: 1, seedVersion: '0', ops: [], seguimientos: [], log: [], params: { ...CRM.DEFAULT_PARAMS }, users: [], perms: {}, adminPin: '', actor: null });
  const ui = { f: {}, sort: {}, tab: {}, tl: 'todo', proy: '' };
  const regions = {};

  /* ================= estado y persistencia ================= */
  function seedState() {
    const d = window.CRM_DATA || {};
    return {
      version: 1, seedVersion: d.version || '0',
      ops: (d.ops || []).map(o => CRM.normalize({ ...o })), seguimientos: d.seguimientos || [], log: d.log || [],
      params: { ...CRM.DEFAULT_PARAMS, ...(d.params || {}) }, users: d.users || CRM.DEFAULT_USERS.map(u => ({ ...u })), perms: d.perms || {}, adminPin: d.adminPin || '', actor: null
    };
  }
  function load() {
    if (!CL.enabled) { try { const raw = localStorage.getItem(LS); if (raw) S = JSON.parse(raw); } catch (e) { S = null; } }
    if (!S || !S.ops) S = CL.enabled ? emptyState() : seedState();
    S.params = { ...CRM.DEFAULT_PARAMS, ...S.params };
    S.ops.forEach(CRM.normalize);
    if (!CL.enabled) ensureUsers();
    S.perms = S.perms || {}; S.adminPin = S.adminPin || '';
    if (!S.users.some(u => u.admin)) { const j = S.users.find(u => u.stage === JEFATURA) || S.users[0]; if (j) j.admin = true; }
    if (!S.actor || !S.users.find(u => u.name === S.actor)) S.actor = S.users[0] && S.users[0].name;
    if (!CL.enabled && S.adminPin && isAdmin(S.actor) && !adminSession()) { const n = S.users.find(u => !u.admin); if (n) S.actor = n.name; }
    recompute();
  }
  function ensureUsers() {
    STAGES.forEach(s => {
      if (s.fixedOwner && !S.users.find(u => u.name === s.fixedOwner)) S.users.push({ name: s.fixedOwner, stage: s.key, rol: s.rol });
      if (s.ownerKey) S.ops.forEach(o => { const n = o[s.ownerKey]; if (n && !S.users.find(u => u.name === n)) S.users.push({ name: n, stage: s.key, rol: s.rol }); });
    });
  }
  let saveT;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => { if (CL.enabled) return syncLocal(); try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { /* sin almacenamiento */ } }, 150);
  }
  function recompute() { D = new Map(S.ops.map(o => [o.id, derive(o, S.params)])); FALT = new Map(); }
  function commit() { const antes = D; recompute(); save(); if (S.actor) { autoAsignarLlegadas(antes); setTimeout(() => avisoAvance(antes), 350); } }
  const getOp = (id) => S.ops.find(o => o.id === id);
  const user = (n) => S.users.find(u => u.name === n);

  /* ================= permisos (el administrador activa o desactiva pantallas y botones) ================= */
  const PERMS = [
    { g: 'v', k: 'v_mi', l: 'Mi día' }, { g: 'v', k: 'v_clientes', l: 'Clientes' }, { g: 'v', k: 'v_equipo', l: 'Equipo' },
    { g: 'v', k: 'v_actividad', l: 'Actividad' }, { g: 'v', k: 'v_agenda', l: 'Agenda' }, { g: 'v', k: 'v_config', l: 'Configurar' },
    { g: 'a', k: 'a_edit', l: 'Editar datos' }, { g: 'a', k: 'a_pasos', l: 'Marcar pasos a mano (excepción)' }, { g: 'a', k: 'a_seg', l: 'Registrar gestiones' }, { g: 'a', k: 'a_tomar', l: 'Tomar y repartir expedientes' },
    { g: 'a', k: 'a_newop', l: 'Nuevo cliente' }, { g: 'a', k: 'a_export', l: 'Descargar Excel' }, { g: 'a', k: 'a_users', l: 'Agregar / quitar usuarios' },
    { g: 'a', k: 'a_params', l: 'Cambiar plazos y metas' }, { g: 'a', k: 'a_import', l: 'Importar y respaldos' }, { g: 'a', k: 'a_delop', l: 'Eliminar clientes' }, { g: 'v', k: 'v_ops', l: 'Resumen de operaciones' }, { g: 'v', k: 'v_cartas', l: 'Cartas fianza' }, { g: 'v', k: 'v_ins', l: 'Inscripciones' }, { g: 'v', k: 'v_dev', l: 'Devoluciones' }, { g: 'v', k: 'v_tiempos', l: 'Tiempos y productividad' }, { g: 'v', k: 'v_carga', l: 'Carga del equipo' }, { g: 'v', k: 'v_cargos', l: 'Actas y cargos' },
    // etapas que cada persona puede ver (por defecto todas; la jefatura las restringe)
    ...[['cob', 'Cobranzas'], ['con', 'Contratos'], ['fin', 'Finanzas'], ['for', 'Formalización'], ['pos', 'Postventa']].map(([s, l]) => ({ g: 'e', k: 'e_' + s, l }))];
  // apagados salvo que la jefatura los active; los pasos se marcan solos al completar los datos
  const PERM_OFF = new Set(['v_config', 'a_users', 'a_params', 'a_import', 'a_delop', 'v_ops', 'a_pasos', 'v_dev', 'v_tiempos', 'v_carga']);
  const verEtapa = (k, n) => can('e_' + k, n);
  // el acceso a etapas lo deciden solo los interruptores de "Etapas que puede ver"
  // mensaje corto del día para el equipo (cambia cada día, igual para todos)
  const MOTIVA = [
    'Cada expediente cerrado es una familia más cerca de su hogar. ',
    'Paso a paso se llega lejos: hoy cierra al menos uno. ',
    'Lo que se anota hoy, no se olvida mañana. ',
    'Un buen seguimiento vale más que mil urgencias. ',
    'Somos un equipo: si alguien se traba, le damos una mano. ',
    'Hecho es mejor que perfecto. ¡A avanzar! ',
    'Tu orden de hoy es la tranquilidad del cliente mañana. ',
    'Primero lo urgente, luego lo importante, siempre con calma. ',
    'Cada dato bien registrado ahorra una llamada. ',
    'Las metas grandes se logran con días pequeños bien hechos. ',
    'Una sonrisa también se nota por teléfono. ',
    'Hoy es un buen día para dejar algo cerrado. ',
    'La constancia gana a la prisa. ',
    'Revisa, confirma y avanza: así trabajamos. ',
    'Lo que hacemos bien se nota en cada entrega. ',
    'Pequeños avances diarios, grandes resultados al mes. ',
    'Pregunta sin miedo: entre todos sabemos más. ',
    'Un expediente al día es un problema menos. ',
    'Gracias por tu esfuerzo: se ve y se valora. ',
    'Empieza por lo que más tiempo lleva esperando. '
  ];
  const motivaHoy = () => { const T = new Date(), d = Math.floor((Date.UTC(T.getFullYear(), T.getMonth(), T.getDate()) - Date.UTC(T.getFullYear(), 0, 1)) / 864e5); return MOTIVA[(d + T.getFullYear()) % MOTIVA.length]; };
  const primeraEtapa = (n) => (STAGES.find(s => verEtapa(s.key, n)) || {}).key;
  const VIEW_PERM = { cargos: 'v_cargos', tiempos: 'v_tiempos', carga: 'v_carga', operaciones: 'v_ops', cartas: 'v_cartas', inscripciones: 'v_ins', devoluciones: 'v_dev', resoluciones: 'v_clientes', devolucion: 'v_dev', mi: 'v_mi', labores: 'v_mi', ingresos: 'v_ops', evolta: 'v_clientes', campos: 'v_config', cobrar: 'v_clientes', clientes: 'v_clientes', cliente: 'v_clientes', usuarios: 'v_equipo', usuario: 'v_equipo', actividad: 'v_actividad', agenda: 'v_agenda', config: 'v_config' };
  const ACT_PERM = { 'respaldo-completo': 'a_import', 'respaldo-drive': 'a_import', 'export-xlsx': 'a_export', 'export-json': 'a_import', 'export-js': 'a_import', import: 'a_import', reset: 'a_import', 'user-add': 'a_users', 'user-edit': 'a_users', 'user-del': 'a_users', newop: 'a_newop', tomar: 'a_tomar', autoassign: 'a_tomar', 'seg-done': 'a_seg', quickseg: 'a_seg', step: 'a_edit', evolta: 'a_edit', 'op-del': 'a_delop', clausula: 'a_edit', 'clausula-manual': 'a_edit', 'campos-excel': 'v_config', 'cobrar-excel': 'v_clientes', evtab: 'a_edit', 'export-ops': 'v_ops', 'export-cobro': 'v_ops', 'importar-excel': 'a_import', 'rs-nueva': 'a_edit', 'rs-buscar': 'a_edit', 'rs-estado': 'a_edit', 'rs-word': 'a_edit', 'rs-excel': 'v_clientes', 'proy-unir': 'a_params', 'ingresos-excel': 'v_ops', 'evolta-sync': 'a_import', 'ops-limpiar': 'v_ops', 'cf-renovar': 'a_edit', 'fz-abrir': 'a_edit', 'fz-op': 'a_edit', 'bf-pausar': 'a_edit', carta: 'a_edit', 'bf-editar': 'a_edit', 'bf-reabrir': 'a_edit', 'cf-devolver': 'a_edit', 'export-cf': 'v_cartas', 'export-ins': 'v_ins' };
  const NOPERM = 'Tu usuario no tiene permiso para esto. Pídeselo al administrador.';
  const isAdmin = (n) => { const u = user(n || S.actor); return !!(u && u.admin); };
  function can(k, n) { n = n || S.actor; const u = user(n); if (!u) return false; if (u.admin) return true; const p = S.perms && S.perms[n]; if (p && k in p) return !!p[k]; return !PERM_OFF.has(k); }
  const hashPin = (p) => { let h = 5381; const s = 'mg|' + p; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); };
  const adminSession = () => { try { return sessionStorage.getItem('crm-mg-adm') === '1'; } catch (e) { return false; } };
  const setAdminSession = (v) => { try { v ? sessionStorage.setItem('crm-mg-adm', '1') : sessionStorage.removeItem('crm-mg-adm'); } catch (e) { } };
  function askPin(title, cb, onCancel) {
    modal({ title, ok: 'Entrar', body: '<div class="form"><label>PIN de administrador<input id="pin" type="password" inputmode="numeric" autocomplete="off"></label></div>',
      onOk: (dlg) => { if (hashPin(dlg.querySelector('#pin').value) !== S.adminPin) { toast('PIN incorrecto'); return false; } setAdminSession(true); cb(); }, onCancel });
    setTimeout(() => { const i = $('#pin'); i && i.focus(); }, 60);
  }

  /* ================= nube: sincronización en tiempo real ================= */
  // lista de correos que Firebase usa para dar acceso: miembros, administradores y jefatura (quien puede dar V°B°)
  const aclOf = (users) => { const em = (L) => L.map(u => (u.email || '').toLowerCase()).filter(Boolean);
    return { members: em(users), admins: em(users.filter(u => u.admin)), jefes: em(users.filter(u => u.admin || u.stage === JEFATURA)) }; };
  const metaOf = () => ({ params: S.params, users: S.users, perms: S.perms });
  function syncLocal() {
    if (!CL.enabled || cloudState !== 'ready') return;
    for (const id in pendingOps) { CL.updateDoc('ops', id, pendingOps[id]); delete pendingOps[id]; }
    S.ops.forEach(o => { if (!cloudIds.has(o.id)) { cloudIds.add(o.id); CL.setDoc('ops', o.id, o); } });
    S.log.forEach(l => { if (!l.id) { l.id = 'l' + l.ts.toString(36) + Math.random().toString(36).slice(2, 6); cloudLog.add(l.id); CL.setDoc('log', l.id, l); } });
    S.seguimientos.forEach(s => { if (!cloudSeg.has(s.id)) { cloudSeg.add(s.id); CL.setDoc('seguimientos', s.id, s); } });
    const m = JSON.stringify(metaOf()); if (m !== lastMeta) { lastMeta = m; CL.setMeta(metaOf()); CL.setAcl(aclOf(S.users)); }
  }
  function actorOf() { const u = S.users.find(x => (x.email || '').toLowerCase() === me); return u ? u.name : null; }
  function applyMeta(d) {
    S.params = { ...CRM.DEFAULT_PARAMS, ...(d.params || {}) }; S.users = d.users || []; S.perms = d.perms || {};
    lastMeta = JSON.stringify(metaOf());
    if (!ui.previewReal) S.actor = actorOf();
  }
  let rT;
  function scheduleRender() {
    clearTimeout(rT);
    rT = setTimeout(function tick() {
      const ae = document.activeElement, busy = $('#dlg').open || (ae && ae.closest && ae.closest('#view') && /INPUT|TEXTAREA|SELECT/.test(ae.tagName));
      if (busy) { rT = setTimeout(tick, 1500); return; }
      const r = route(); if (r.view === 'cliente' && $('#f-head') && getOp(r.arg)) { refreshFicha(r.arg); $('#nav').innerHTML = navHtml(r); renderTop(); } else render(true);
    }, 250);
  }
  function updGate() {
    if (cloudState === 'denied') return render();
    if (!metaLoaded || !opsLoaded) return;
    let st;
    if (metaMissing && !S.users.length) st = 'seed';
    else if (!S.actor) { st = 'denied'; denyMsg = `Tu correo (${authEmail}) no figura en el equipo. Pide a la administradora que te agregue en Equipo.`; }
    else st = 'ready';
    const was = cloudState; cloudState = st;
    if (st === 'ready' && was !== 'ready') { startBuzon(); startDev(); startCg(); }
    if (st === 'ready' && was !== 'ready' && isAdmin()) CL.setAcl(aclOf(S.users)); // mantiene al día quién es jefatura para las reglas de Firebase
    if (st === 'ready' && was !== 'ready') { recompute(); try { if (!localStorage.getItem('crm-mg-welcome')) setTimeout(showWelcome, 350); } catch (e) { } }
    render(was === 'ready');
  }
  function stopCloud() { stopBuzon(); stopDev(); stopCg(); if (unsub) { unsub(); unsub = null; } clearTimeout(rT); S = emptyState(); recompute(); cloudIds.clear(); cloudSeg.clear(); cloudLog.clear(); metaLoaded = opsLoaded = metaMissing = false; lastMeta = ''; for (const k in pendingOps) delete pendingOps[k]; ui.previewReal = null; }
  function startCloud(email) {
    stopCloud(); cloudState = 'loading'; authEmail = email; me = (email || '').toLowerCase();
    const upsert = (arr, ch, set) => { let dirty = false; ch.forEach(c => { if (c.type === 'removed') return; set.add(c.id); const i = arr.findIndex(x => x.id === c.id); if (i >= 0) arr[i] = c.data; else arr.push(c.data); if (!c.pending) dirty = true; }); return dirty; };
    unsub = CL.listen({
      meta: (d) => { metaLoaded = true; metaMissing = !d; if (d) { applyMeta(d); recompute(); if (cloudState === 'ready') { if (!S.actor) { cloudState = 'denied'; denyMsg = 'Ya no tienes acceso al CRM.'; } scheduleRender(); } } updGate(); },
      ops: (ch) => { let dirty = false; ch.forEach(c => { if (c.type === 'removed') { S.ops = S.ops.filter(o => o.id !== c.id); cloudIds.delete(c.id); dirty = true; return; } cloudIds.add(c.id); const o = CRM.normalize({ ...c.data }); const i = S.ops.findIndex(x => x.id === c.id); if (i >= 0) S.ops[i] = o; else S.ops.push(o); if (!c.pending) dirty = true; }); recompute(); if (!opsLoaded) { opsLoaded = true; updGate(); } else if (dirty && cloudState === 'ready') scheduleRender(); },
      seg: (ch) => { if (upsert(S.seguimientos, ch, cloudSeg) && cloudState === 'ready') scheduleRender(); },
      log: (ch) => { if (upsert(S.log, ch, cloudLog) && cloudState === 'ready') scheduleRender(); },
      error: (c, e) => { cloudState = 'denied'; denyMsg = e && e.code === 'permission-denied' ? `Tu correo (${authEmail}) no tiene acceso. Pide a la administradora que te agregue en Equipo.` : 'No se pudo conectar: ' + (e && e.message); render(); }
    });
  }
  async function seedCloud() {
    const st = seedState(); let users = st.users.map(u => ({ ...u }));
    const boss = users.find(u => u.stage === JEFATURA) || users[0]; boss.email = me; boss.admin = true;
    toast('Subiendo datos a la nube…');
    try {
      await CL.setAcl(aclOf(users));
      await CL.batchSet('ops', st.ops); await CL.batchSet('seguimientos', st.seguimientos); await CL.batchSet('log', st.log.map((l, i) => ({ ...l, id: l.id || 'seed' + i })));
      await CL.setMeta({ params: st.params, users, perms: {} }); toast('✓ Datos subidos');
    } catch (e) { toast('No se pudo subir: ' + (e.code || e.message)); }
  }
  const AUTH_ERR = { 'auth/invalid-credential': 'Correo o contraseña incorrectos', 'auth/wrong-password': 'Correo o contraseña incorrectos', 'auth/user-not-found': 'Ese correo no tiene cuenta', 'auth/invalid-email': 'Correo no válido', 'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.', 'auth/network-request-failed': 'Sin conexión a internet' };
  function gateHtml() {
    const logo = '<h1>CRM</h1>';
    if (cloudState === 'login') return `<div class="gcard">${logo}<p class="muted">Entra con tu correo para trabajar en equipo y en tiempo real.</p>${navigator.onLine ? '' : '<p class="ev-falta">Sin internet no se puede iniciar sesión. Si ya habías entrado en esta computadora, espera a que vuelva la conexión o usa los datos del celular.</p>'}<form id="login-form" class="form"><label>Correo<input type="email" id="lg-e" autocomplete="username" required></label><label>Contraseña<input type="password" id="lg-p" autocomplete="current-password" required></label>${idleMsg ? `<p class="small cl-wait" style="margin:0">${esc(idleMsg)}</p>` : ''}<button class="btn pri" type="submit">Entrar</button></form><button class="btn sm" data-act="login-reset" style="margin-top:10px">Olvidé mi contraseña / crear contraseña</button><p class="gfoot">Creado por el Área de Contratos y Cobranzas</p></div>`;
    if (cloudState === 'seed') return `<div class="gcard">${logo}<p>Todavía no hay datos en la nube.</p><p class="muted small">Si eres la administradora, sube ahora los 139 expedientes iniciales. Quedarás como administradora con el correo <b>${esc(authEmail)}</b>.</p><button class="btn pri" data-act="seed">Subir datos iniciales</button> <button class="btn" data-act="logout">Salir</button></div>`;
    if (cloudState === 'denied') return `<div class="gcard">${logo}<p>${esc(denyMsg)}</p><button class="btn" data-act="logout">Cerrar sesión</button></div>`;
    return `<div class="gcard">${logo}<p class="muted">Conectando…</p></div>`;
  }
  function gateCheck() {
    const g = $('#gate'); if (!CL.enabled) { g.hidden = true; return true; }
    const ok = cloudState === 'ready'; g.hidden = ok; document.body.classList.toggle('gated', !ok);
    if (!ok) { if (!g.querySelector('#login-form') || cloudState !== 'login') g.innerHTML = gateHtml(); }
    return ok;
  }

  /* ================= componentes ================= */
  const initials = (n) => n.split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const stageKeyOfUser = (u) => u.stage;
  const sbadge = (k) => { const s = STAGE[k]; return `<span class="sbadge" style="--sc:${colVar(k)}"><i>${s.n}</i>${s.name}</span>`; };
  const alertBadge = (a) => a ? alertChip(a) : '';
  const semBadge = (s) => ({ ROJO: `<span class="badge rojo">Vencido</span>`, AMARILLO: `<span class="badge amar">Por vencer</span>`, VERDE: `<span class="badge verde">En plazo</span>`, COMPLETADO: `<span class="badge verde">Completado</span>` }[s] || '<span class="muted">—</span>');
  const stateChip = (st) => st === 'espera' ? '<span class="badge bf">En espera · Bien futuro</span>' : st === 'culminada' ? `<span class="badge verde">Culminada</span>` : st === 'actual' ? `<span class="badge" style="background:var(--accent-soft);color:var(--accent)">En curso</span>` : `<span class="badge gris">Por llegar</span>`;
  const cumpBadge = (c) => c === 'FUERA DE PLAZO' ? `<span class="badge rojo">Fuera de plazo</span>` : c === 'PROXIMO A VENCER' ? `<span class="badge amar">Próximo a vencer</span>` : c ? `<span class="badge verde">Dentro del plazo</span>` : '<span class="muted">—</span>';
  const respCell = (n) => n === 'Sin asignar' ? `<span class="badge rojo plain">Sin asignar</span>` : (n === '—' ? '—' : userLink(n));
  const userLink = (n) => `<a href="#/usuario/${encodeURIComponent(n)}">${esc(n)}</a>`;
  const opLink = (o) => `<a href="#/cliente/${o.id}"><b>${esc(o.cliente)}</b></a><div class="small muted">${o.id} · ${esc(o.proyecto || '')} ${esc(o.unidad || '')}</div>`;
  const bar = (p) => `<div style="display:flex;gap:8px;align-items:center"><div class="bar" style="width:70px"><span style="width:${p}%"></span></div><span class="small muted">${p}%</span></div>`;

  /* ---------- lenguaje claro, iconos y gráficos ---------- */
  const ALERT_LABEL = { 'Inmediato': 'Urgente', 'Por acumulación': 'En riesgo', 'Bajo control': 'En orden', 'Cerrado': 'Cerrado' };
  const ALERT_HELP = { 'Inmediato': 'Sin responsable, carta fianza bloqueada o vencimiento pasado. Hay que actuar hoy.', 'Por acumulación': 'Fuera de plazo o con semáforo rojo. Si no se atiende, se vuelve urgente.', 'Bajo control': 'Avanza dentro de los plazos.', 'Cerrado': 'Pasó por las 5 etapas.' };
  const ALERT_CLS = { 'Inmediato': 'rojo', 'Por acumulación': 'amar', 'Bajo control': 'verde', 'Cerrado': 'gris' };
  const ALERT_FILL = { 'Inmediato': 'var(--f-rojo)', 'Por acumulación': 'var(--f-amar)', 'Bajo control': 'var(--f-verde)', 'Cerrado': 'var(--f-gris)' };
  const CUELLO_LABEL = { 'Interno - Legal': 'Equipo legal (fuera de plazo)', 'Banco': 'Banco (carta fianza / minuta)', 'Notaría': 'Notaría (trámite notarial)', 'Cliente': 'Cliente (cobranza demorada)' };
  const IC = {
    folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    open: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    alert: '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/></svg>',
    late: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M10 15l4 4M14 15l-4 4"/></svg>',
    nouser: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 9l5 5M22 9l-5 5"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21a2 2 0 0 0 4 0"/></svg>',
    help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17v.5"/></svg>'
  };
  const tip = (t) => `<span class="tip" tabindex="0" data-tip="${esc(t)}">?</span>`;
  const hint = (t) => `<details class="hint"><summary>¿Cómo leer esta pantalla?</summary><div>${t}</div></details>`;
  const alertChip = (a) => `<span class="badge ${ALERT_CLS[a]}" title="${esc(ALERT_HELP[a] || '')}">${ALERT_LABEL[a] || a}</span>`;

  function donut(segs, big, small) {
    const tot = segs.reduce((x, s) => x + s.value, 0) || 1, R = 52, C = 2 * Math.PI * R; let off = 0;
    const arcs = segs.filter(s => s.value > 0).map(s => { const len = s.value / tot * C; const el = `<circle cx="70" cy="70" r="${R}" fill="none" style="stroke:${s.color}" stroke-width="20" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${esc(s.label)}: ${s.value}</title></circle>`; off += len; return el; }).join('');
    return `<svg viewBox="0 0 140 140" class="donut" role="img" aria-label="${esc(small)}"><circle cx="70" cy="70" r="${R}" fill="none" style="stroke:var(--gris-bg)" stroke-width="20"/>${arcs}<text x="70" y="70" text-anchor="middle" class="d-big">${big}</text><text x="70" y="88" text-anchor="middle" class="d-small">${esc(small)}</text></svg>`;
  }
  function monthsCols(P) {
    const T = today(), ms = []; for (let i = 5; i >= 0; i--) { const d = new Date(T.getFullYear(), T.getMonth() - i, 1); ms.push({ k: iso(d).slice(0, 7), l: d.toLocaleString('es-PE', { month: 'short' }).replace('.', '') }); }
    const cnt = ms.map(m => { const c = {}; STAGES.forEach(s => c[s.key] = P.filter(p => p.k === s.key && p.fin && p.fin.slice(0, 7) === m.k).length); return { ...m, c, t: Object.values(c).reduce((x, y) => x + y, 0) }; });
    const max = Math.max(1, ...cnt.map(m => m.t));
    return `<div class="months">${cnt.map(m => `<div class="mcol" title="${m.t} procesos culminados en ${m.l}"><span class="mt">${m.t || ''}</span><div class="mstack" style="height:${Math.round(m.t / max * 100)}%">${STAGES.map(s => m.c[s.key] ? `<i style="flex:${m.c[s.key]};background:${colVar(s.key)}" title="${s.name}: ${m.c[s.key]}"></i>` : '').join('')}</div><span class="ml">${m.l}</span></div>`).join('')}</div>`;
  }

  // clientes ingresados por asistentes quedan pendientes hasta el V°B° de la administración: no entran a etapas, resúmenes ni reparto
  const pendienteIngreso = (o) => !!(o.aprob && o.aprob.estado !== 'aprobado');
  const rows = (conPendientes) => S.ops.filter(o => (!ui.proy || o.proyecto === ui.proy) && (conPendientes || !pendienteIngreso(o))).map(o => ({ o, d: D.get(o.id) }));

  function region(id, fn) { regions[id] = fn; return `<div id="${id}">${fn()}</div>`; }
  function refresh(id) { const el = document.getElementById(id); if (el && regions[id]) el.innerHTML = regions[id](); }
  function flt(view, def) { return ui.f[view] || (ui.f[view] = { ...def }); }

  function tbl(id, cols, data, emptyMsg) {
    const st = ui.sort[id]; let r = data.slice();
    if (st && cols[st.i] && cols[st.i].s) {
      const g = cols[st.i].s;
      r.sort((a, b) => { const x = g(a) ?? '', y = g(b) ?? ''; return (x > y ? 1 : x < y ? -1 : 0) * st.dir; });
    }
    if (!r.length) return `<div class="tw"><div class="empty">${emptyMsg || 'Sin resultados con estos filtros.'}</div></div>`;
    return `<div class="tw"><table><thead><tr>${cols.map((c, i) => `<th class="${c.cls || ''} ${c.s ? '' : 'ns'}" ${c.s ? `data-act="sort" data-t="${id}" data-i="${i}"` : ''}>${c.h}${st && st.i === i ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>${r.map(x => `<tr>${cols.map(c => `<td class="${c.cls || ''}" data-label="${esc(String(c.h).replace(/<[^>]+>/g, ''))}">${c.f(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  const uniq = (fn) => [...new Set(S.ops.map(fn).filter(Boolean))].sort();
  const match = (r, q) => { if (!q) return true; const ev = /idproforma=(\d+)/i.exec(q); if (ev) return String(r.o.idProforma || '') === ev[1]; return [r.o.cliente, r.o.id, r.o.dni, r.o.proyecto, r.o.unidad, r.o.vendedor, r.d.responsable, r.o.idProforma].join(' ').toLowerCase().includes(q.toLowerCase()); };

  /* ================= toast / modal ================= */
  let toastT;
  function toast(msg, undo) {
    const t = $('#toast'); t.textContent = msg;
    if (undo) { const b = document.createElement('button'); b.textContent = 'Deshacer'; b.onclick = () => { t.classList.remove('show'); undo(); }; t.appendChild(b); }
    t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), undo ? 6500 : 2400);
  }
  function modal({ title, body, ok = 'Guardar', cancel = 'Cancelar', onOk, onCancel, wide }) {
    const dlg = $('#dlg'); dlg.classList.toggle('wide', !!wide);
    dlg.innerHTML = `<form method="dialog" autocomplete="off"><div class="dlg-h"><span>${esc(title)}</span><button type="button" class="dlg-x" data-m="x" aria-label="Cerrar" title="Cerrar">✕</button></div><div class="dlg-b">${body}</div><div class="dlg-f">${cancel ? `<button type="button" class="btn" data-m="cancel">${cancel}</button>` : ''}<button type="button" class="btn pri" data-m="ok">${ok}</button></div></form>`;
    dlg.onclose = () => { if (onCancel && !dlg._ok) onCancel(); dlg._ok = false; };
    dlg.querySelector('[data-m=ok]').onclick = () => { if (onOk && onOk(dlg) === false) return; dlg._ok = true; dlg.close(); };
    const c = dlg.querySelector('[data-m=cancel]'); if (c) c.onclick = () => dlg.close();
    dlg.querySelector('[data-m=x]').onclick = () => dlg.close();
    dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); }; // tocar fuera de la ventana la cierra
    dlg.showModal();
  }
  const ask = (msg, ok) => new Promise(res => modal({ title: 'Confirmar', body: `<p>${esc(msg)}</p>`, ok: ok || 'Sí, continuar', onOk: () => res(true), onCancel: () => res(false) }));

  /* ================= edición de campos ================= */
  function fmtVal(k, v) {
    if (v === '' || v == null) return '(vacío)';
    const f = Object.values(FIELDS).flat().find(x => x.k === k);
    if (f && f.t === 'date') return fdate(v);
    if (f && f.t === 'number') return Number(v).toLocaleString('es-PE');
    return String(v);
  }
  function setField(id, k, raw) {
    const op = getOp(id); if (!op) return false;
    let v = raw; if (v === '' || v == null) v = undefined; else if (CRM.NUM_KEYS.has(k)) v = Number(v);
    if (op[k] === v) return false;
    if (k === 'cob_porRecibir' && v !== undefined && v <= 0 && !op.cob_fCulm) setField(id, 'cob_fCulm', iso(today())); // la inicial llegó a 0: Cobranzas culmina hoy
    const before = op[k];
    if (v === undefined) delete op[k]; else op[k] = v;
    (pendingOps[id] = pendingOps[id] || {})[k] = v === undefined ? CL.DEL : v;
    S.log.push({ ts: Date.now(), usuario: S.actor, opId: id, etapa: k.includes('_') ? k.split('_')[0] : 'gen', campo: k, antes: before ?? '', despues: v ?? '' });
    if (S.log.length > 6000) S.log.splice(0, S.log.length - 6000);
    commit();
    if (v && TP_FECHAS.includes(k)) setTimeout(() => { const p = tpProblemas([op]).find(x => x.txt.includes(fdate(v))); if (p) toast('Revisa la fecha: ' + p.txt); }, 50);
    if (!ui.nfSet && op.fechaInfo && op.fechaInfo[k] && v !== undefined) setTimeout(() => setInfo(id, k, null), 0);
    autoTomar(op, k);
    return true;
  }

  /* ================= acciones de un toque ================= */
  // si una asistente completa un dato de su etapa y el cliente no tiene responsable, queda como responsable
  function autoTomar(op, k) {
    const u = user(S.actor); if (!u || !STAGE[u.stage] || !op) return;
    const st = STAGES.find(x => (FIELDS[x.key] || []).some(f => f.k === k)); if (!st || st.key !== u.stage) return;
    const ok = STAGE[st.key].ownerKey; if (!ok || k === ok || (op[ok] && op[ok] !== 'Sin asignar')) return;
    setField(op.id, ok, S.actor);
    if (st.key === 'con' && !op.con_fAsignacion) setField(op.id, 'con_fAsignacion', iso(today()));
    if (st.key === 'cob' && !op.cob_fInicio) setField(op.id, 'cob_fInicio', iso(today()));
    if (st.key === 'for' && !op.for_fInicio) setField(op.id, 'for_fInicio', iso(today()));
    setTimeout(() => toast(`Quedaste como responsable de ${STAGE[st.key].name} de ${op.cliente}`), 700);
  }
  const applyMany = (id, obj) => { const op = getOp(id); const prev = {}; let ch = false; for (const k in obj) { prev[k] = op[k] === undefined ? '' : op[k]; if (setField(id, k, obj[k])) ch = true; } return ch ? prev : null; };
  const rerenderOp = (id) => { if ($('#f-head')) { refreshFicha(id); $('#nav').innerHTML = navHtml(route()); } else render(true); };
  function pickStageUser(sk, cb) {
    const me = user(S.actor); if (me && me.stage === sk) return cb(S.actor);
    const us = S.users.filter(u => u.stage === sk);
    if (!us.length) return toast('No hay usuarios en esta etapa. Agrégalos en Equipo.');
    if (us.length === 1) return cb(us[0].name);
    bigChoice('¿Quién es el responsable?', us.map(u => [u.name, initials(u.name), u.name]), cb);
  }
  function bigChoice(title, opts, cb) {
    modal({ title, ok: 'Cerrar', cancel: '', body: `<div class="bigopts">${opts.map(([v, ic, l]) => `<button type="button" class="bigopt" data-val="${esc(v)}"><i>${esc(ic)}</i><span>${esc(l)}</span></button>`).join('')}</div>` });
    const dlg = $('#dlg'); dlg.querySelector('[data-m=ok]').hidden = true;
    dlg.querySelectorAll('.bigopt').forEach(b => b.onclick = () => { const v = b.dataset.val; dlg.close(); cb(v); });
  }
  function stepTap(opId, sk, i) {
    const d = D.get(opId), it = d && d.check[sk][i]; if (!it) return;
    if (it.tab) { if (!can('a_edit')) return toast(NOPERM); return openTab(getOp(opId), it.tab); } // un solo paso: pegar la captura de Evolta
    const done = (prev, msg) => { if (!prev) return; rerenderOp(opId); toast(msg, () => { applyMany(opId, prev); rerenderOp(opId); }); };
    // Los pasos se marcan solos al completar los datos. Marcarlos (o desmarcarlos) a mano es una excepción de jefatura.
    // Elegir una opción (p. ej. "¿aplica carta fianza?") sí es completar un dato.
    if (!can('a_pasos') && !(it.choose && !it.done)) {
      toast(it.done ? 'Este paso se completó con los datos. Para cambiarlo, corrige el dato en "Editar datos a mano".' : 'Este paso se marca solo al completar su dato. Marcarlo a mano requiere autorización de jefatura.');
      return openEditor(sk, it.set && Object.keys(it.set)[0]);
    }
    if (it.done) {
      if (it.set && !('cob_porRecibir' in it.set)) { const clr = {}; Object.keys(it.set).forEach(k => clr[k] = ''); return done(applyMany(opId, clr), 'Paso desmarcado'); }
      return openEditor(sk);
    }
    if (it.choose) return bigChoice(it.label, it.choose.opts, (v) => done(applyMany(opId, { [it.choose.k]: v }), 'Guardado'));
    if (it.set) {
      const needsMe = Object.values(it.set).includes('$me');
      const go = (who) => { const o = {}; for (const k in it.set) { const v = it.set[k]; o[k] = v === '$today' ? iso(today()) : v === '$me' ? who : v; }
        const prev = applyMany(opId, o);
        if (prev) { S.log.push({ ts: Date.now(), usuario: S.actor, opId, etapa: sk, campo: 'paso_manual', antes: '', despues: it.label }); commit(); } // queda constancia de la excepción
        done(prev, '✓ ' + it.label); };
      return needsMe ? pickStageUser(sk, go) : go();
    }
    openEditor(sk);
  }
  function openEditor(sk, campo) {
    const sc = $('#sc-' + sk); if (!sc) { toast('Abre la ficha del cliente para completar este dato'); return; }
    sc.open = true; const fe = sc.querySelector('details.fe'); if (fe) fe.open = true;
    sc.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const f = (campo && sc.querySelector(`[data-fk="${campo}"]`)) || sc.querySelector('[data-fk]'); // directo al dato de ese paso
    if (f) setTimeout(() => { f.focus({ preventScroll: true }); const lb = f.closest('.f'); if (lb) { lb.classList.add('resalta'); setTimeout(() => lb.classList.remove('resalta'), 2500); } }, 300);
  }
  const OUTCOMES = { Llamada: ['Contestó, todo en orden', 'No contestó', 'Pidió más tiempo', 'Confirmó fecha de firma', 'Prometió pago'], WhatsApp: ['Envié mensaje', 'Cliente respondió', 'Envié documentos', 'Sin respuesta'], Correo: ['Envié correo', 'Cliente respondió', 'Envié documentos'], Reunión: ['Reunión realizada', 'Reunión reprogramada'], Trámite: ['Presenté documentos', 'Recogí documentos', 'Seguimiento en notaría', 'Seguimiento en banco'], Nota: [] };
  const TIPO_IC = { Llamada: '', WhatsApp: '', Correo: '', Reunión: '', Trámite: '', Nota: '' };
  function quickSeg(opId, tipo) {
    const o = getOp(opId), d = D.get(opId); let out = '', when = '';
    const days = (n) => { const x = new Date(today()); x.setDate(x.getDate() + n); return iso(x); };
    const DATES = [['', 'Sin fecha'], [days(1), 'Mañana'], [days(3), 'En 3 días'], [days(7), 'En 1 semana']];
    modal({ title: `${TIPO_IC[tipo]} ${tipo} · ${o.cliente}`, ok: 'Guardar', body: `<div class="qchips" id="q-out">${(OUTCOMES[tipo] || []).map(x => `<button type="button" class="chipb big" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <label class="small muted">Detalle (opcional)<textarea id="q-det" rows="2" placeholder="Escribe solo si hace falta"></textarea></label>
      <div class="small muted" style="margin:10px 0 4px">¿Cuándo volver a contactar?</div><div class="qchips" id="q-when">${DATES.map(([v, l]) => `<button type="button" class="chipb big ${v === '' ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`,
      onOk: (dlg) => {
        const det = dlg.querySelector('#q-det').value.trim(), nota = [out, det].filter(Boolean).join('. ');
        if (!nota) { toast('Elige un resultado o escribe un detalle'); return false; }
        S.seguimientos.push({ id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), opId, ts: Date.now(), usuario: S.actor, tipo, etapa: d.etapa === 'cerrado' ? 'pos' : d.etapa, nota, proxima: when ? 'Volver a contactar' : '', fCompromiso: when, resuelto: false });
        save(); rerenderOp(opId); toast('✓ Gestión registrada'); } });
    const dlg = $('#dlg');
    const pick = (box, set) => box && box.querySelectorAll('.chipb').forEach(b => b.onclick = () => { box.querySelectorAll('.chipb').forEach(x => x.classList.remove('on')); b.classList.add('on'); set(b.dataset.v); });
    pick(dlg.querySelector('#q-out'), v => out = v); pick(dlg.querySelector('#q-when'), v => when = v);
  }
  /* Reparto. En Contratos: 1) cartera — el expediente va a quien tiene ese proyecto a cargo, salvo que ya tenga
     `topeCarga` expedientes más que el menos cargado; 2) si no, al de menos carga; 3) se reparte primero lo más urgente
     (desembolso más cercano). En las demás etapas: al de menos carga, empezando por el más antiguo. */
  const SMART = new Set(['con']);
  const urgencia = (r) => desembolsoEsperado(r.o, null, r.d).fecha || '9999';
  function elegir(us, load, o, k) {
    const min = Math.min(...us.map(u => load[u.name])), menos = us.reduce((m, u) => load[u.name] < load[m.name] ? u : m);
    if (!SMART.has(k)) return { u: menos, por: 'menor carga' };
    const duenos = us.filter(u => (u.proyectos || []).includes(o.proyecto));
    if (duenos.length) {
      const d = duenos.reduce((m, u) => load[u.name] < load[m.name] ? u : m);
      if (load[d.name] - min < (S.params.topeCarga || 5)) return { u: d, por: `cartera ${o.proyecto}` };
      return { u: menos, por: `${d.name} superó el tope de carga` };
    }
    return { u: menos, por: 'menor carga (proyecto sin responsable)' };
  }
  function cargaDe(k, us) { const load = {}; us.forEach(u => load[u.name] = 0); S.ops.forEach(o => { const d = D.get(o.id); if (d && d.state[k] === 'actual' && load[d.owner[k]] !== undefined) load[d.owner[k]]++; }); return load; }
  function planAssign(soloIds) {
    const plan = [], all = S.ops.filter(o => !pendienteIngreso(o) && (!soloIds || soloIds.has(o.id))).map(o => ({ o, d: D.get(o.id) }));
    STAGES.filter(s => s.ownerKey).forEach(s => {
      const us = S.users.filter(u => u.stage === s.key); if (!us.length) return;
      const load = cargaDe(s.key, us);
      const pend = all.filter(r => r.d.state[s.key] === 'actual' && r.d.owner[s.key] === 'Sin asignar');
      pend.sort(SMART.has(s.key) ? (x, y) => urgencia(x) < urgencia(y) ? -1 : urgencia(x) > urgencia(y) ? 1 : (y.d.diasTotal || 0) - (x.d.diasTotal || 0) : (x, y) => (y.d.diasTotal || 0) - (x.d.diasTotal || 0));
      pend.forEach(r => { const e = elegir(us, load, r.o, s.key); load[e.u.name]++; plan.push({ op: r.o.id, key: s.ownerKey, who: e.u.name, stage: s.key, por: e.por }); });
    });
    return plan;
  }
  const applyPlan = (plan) => plan.forEach(p => { setField(p.op, p.key, p.who); const o = getOp(p.op); if (p.stage === 'con' && !o.con_fAsignacion) setField(p.op, 'con_fAsignacion', iso(today())); if (p.stage === 'cob' && !o.cob_fInicio) setField(p.op, 'cob_fInicio', iso(today())); if (p.stage === 'for' && !o.for_fInicio) setField(p.op, 'for_fInicio', iso(today())); });
  /* Al llegar a Contratos (por un cambio hecho aquí) el expediente se asigna solo */
  let autoBusy = false;
  function autoAsignarLlegadas(antes) {
    if (autoBusy || !S.params.autoAsignar) return;
    const llegan = new Set(S.ops.filter(o => { const d = D.get(o.id), a = antes.get(o.id); return d && a && SMART.has(d.etapa) && a.etapa !== d.etapa && d.owner[d.etapa] === 'Sin asignar'; }).map(o => o.id));
    if (!llegan.size) return;
    autoBusy = true;
    try { const plan = planAssign(llegan).filter(p => SMART.has(p.stage)); applyPlan(plan); const msg = plan.map(p => `${getOp(p.op).cliente} pasó a ${STAGE[p.stage].name} y se asignó a ${p.who} (${p.por})`).join(' · ');
      if (msg) setTimeout(() => toast(msg), 300); } // después del "Guardado" para que se alcance a leer
    finally { autoBusy = false; }
  }
  function autoAssign() {
    const plan = planAssign(); if (!plan.length) return toast('No hay expedientes sin responsable ');
    const by = {}; plan.forEach(p => { (by[p.stage] = by[p.stage] || {})[p.who] = (by[p.stage][p.who] || 0) + 1; });
    const det = plan.filter(p => SMART.has(p.stage)).map(p => `<tr><td>${esc(getOp(p.op).cliente)}</td><td>${esc(getOp(p.op).proyecto || '')}</td><td><b>${esc(p.who)}</b></td><td class="small muted">${esc(p.por)}</td></tr>`).join('');
    modal({ title: `Repartir ${plan.length} expedientes`, ok: 'Repartir ahora', wide: !!det, body: `<p class="muted" style="margin-top:0"><b>Contratos:</b> cada expediente va a quien tiene su proyecto a cargo (salvo que ya tenga ${S.params.topeCarga || 5} o más expedientes que el otro), y se reparte primero lo de desembolso más cercano. <b>Otras etapas:</b> al de menos carga, empezando por los más antiguos.</p>${Object.keys(by).map(k => `<div style="margin:8px 0">${sbadge(k)}<div class="small" style="margin-top:4px">${Object.entries(by[k]).map(([n, c]) => `<b>${esc(n)}</b> +${c}`).join(' · ')}</div></div>`).join('')}
      ${det ? `<details><summary class="small">Ver detalle de Contratos</summary><div class="ev-tw"><table class="ev-t"><thead><tr><th>Cliente</th><th>Proyecto</th><th>Asignado a</th><th>Motivo</th></tr></thead><tbody>${det}</tbody></table></div></details>` : ''}`,
      onOk: () => { const prevAll = plan.map(p => ({ id: p.op, k: p.key })); applyPlan(plan); toast(`✓ ${plan.length} expedientes repartidos`, () => { prevAll.forEach(x => setField(x.id, x.k, '')); render(true); }); render(true); } });
  }
  function fabMenu() {
    const b = (act, ic, l, on) => on ? `<button type="button" class="bigopt" data-act="${act}" data-close><i>${ic}</i><span>${l}</span></button>` : '';
    modal({ title: '¿Qué quieres hacer?', ok: 'Cerrar', cancel: '', body: `<div class="bigopts">${b('fab-seg', '', 'Anotar una gestión', can('a_seg'))}${b('newop', '➕', 'Nuevo cliente', can('a_newop'))}${b('goto" data-href="#/mi', '', 'Mi día', can('v_mi'))}${b('goto" data-href="#/cargos', '', 'Cargo de documentos', can('v_cargos'))}${b('acta-elegir', '', 'Acta de entrega', can('v_cargos') && can('a_edit'))}${b('export-xlsx', '', 'Descargar Excel', can('a_export'))}</div>` });
    $('#dlg').querySelector('.dlg-f').hidden = true; // se cierra con la ✕ o tocando fuera
  }
  function pickList(q) {
    const box = $('#pk-list'); if (!box) return;
    const list = rows(true).filter(r => match(r, q)).sort((x, y) => (x.d.etapa === 'cerrado') - (y.d.etapa === 'cerrado')).slice(0, 8);
    box.innerHTML = list.length ? list.map(r => `<button type="button" class="pk" data-act="${ui.pickAct || 'pick-client'}" data-op="${r.o.id}" data-close><b>${esc(r.o.cliente)}</b><span class="small muted">${esc(r.o.proyecto || '')} ${esc(r.o.unidad || '')} · ${r.d.etapa === 'cerrado' ? 'Cerrado' : STAGE[r.d.etapa].name}</span></button>`).join('') : '<div class="empty">Sin resultados</div>';
  }
  function clientPicker(act, title) { ui.pickAct = act || 'pick-client'; modal({ title: title || '¿De qué cliente?', ok: 'Cerrar', cancel: '', body: '<input type="search" id="pk-q" placeholder="Escribe el nombre, DNI o proyecto…" autocomplete="off"><div id="pk-list" class="pklist"></div>' }); $('#dlg').querySelector('[data-m=ok]').hidden = true; pickList(''); setTimeout(() => { const i = $('#pk-q'); i && i.focus(); }, 60); }

  /* ================= vistas ================= */
  function pageHead(title, sub, extra, tipText) {
    let acc = extra || ''; const bs = acc.match(/<button[\s\S]*?<\/button>/g) || [];
    if (bs.length >= 3 && acc.replace(/<button[\s\S]*?<\/button>/g, '').trim() === '') { // más de 2 botones: se ven los principales y el resto va en un menú
      const pri = bs.filter(b => /class="[^"]*\bpri\b/.test(b)), vis = (pri.length ? pri : [bs[0]]).slice(0, 2), resto = bs.filter(b => !vis.includes(b));
      acc = vis.join(' ') + (resto.length ? ` <details class="mas-acc"><summary class="btn">Más acciones</summary><div class="menu">${resto.join('')}</div></details>` : '');
    }
    return `<div class="page-h"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="page-acc">${acc}</div></div>${tipText ? hint(tipText) : ''}`;
  }

  /* ---- Resumen / torre de control ---- */
  function userStats(u) {
    const sk = u.stage;
    if (sk === JEFATURA) return { stage: sk, cartera: 0, cul: 0, crit: 0, fuera: 0, seg: S.seguimientos.filter(s => s.usuario === u.name && !s.resuelto).length, act7: activity7(u.name) };
    const mine = rows().filter(r => r.d.owner[sk] === u.name);
    const act = mine.filter(r => r.d.state[sk] === 'actual');
    return { stage: sk, cartera: act.length, cul: mine.filter(r => r.d.state[sk] === 'culminada').length, crit: act.filter(r => r.d.alerta === 'Inmediato').length,
      fuera: act.filter(r => r.d.conCump === 'FUERA DE PLAZO').length, seg: S.seguimientos.filter(s => s.usuario === u.name && !s.resuelto).length, act7: activity7(u.name) };
  }
  function activity7(n) {
    const lim = Date.now() - 7 * 86400000, u = user(n), ns = [n, ...((u && u.antes) || [])];
    return S.log.filter(l => ns.includes(l.usuario) && l.ts >= lim).length + S.seguimientos.filter(s => s.usuario === n && s.ts >= lim).length;
  }
  function loadTable(id) {
    const cols = [
      { h: 'Usuario', f: u => `<div style="display:flex;gap:9px;align-items:center"><span class="avatar" style="--sc:${colVar(u.stage)};width:28px;height:28px;font-size:11px">${initials(u.name)}</span><div>${userLink(u.name)}<div class="small muted">${esc(u.rol || '')}</div></div></div>`, s: u => u.name },
      { h: 'Etapa', f: u => u.stage === JEFATURA ? '<span class="sbadge" style="--sc:var(--c-jef)">Jefatura</span>' : sbadge(u.stage), s: u => u.stage },
      { h: 'En cartera', cls: 'r', f: u => u.st.cartera, s: u => u.st.cartera },
      { h: 'Críticos', cls: 'r', f: u => u.st.crit ? `<span class="badge rojo plain">${u.st.crit}</span>` : 0, s: u => u.st.crit },
      { h: 'Culminados', cls: 'r', f: u => u.st.cul, s: u => u.st.cul },
      { h: 'Seguim. pendientes', cls: 'r', f: u => u.st.seg, s: u => u.st.seg },
      { h: 'Acciones 7 días', cls: 'r', f: u => u.st.act7, s: u => u.st.act7 }
    ];
    return tbl(id, cols, S.users.map(u => ({ ...u, st: userStats(u) })));
  }

  function vResumen() {
    const all = rows(), T = today(), h = new Date().getHours();
    const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches', nombre = (S.actor || '').split(' ')[0];
    const abiertos = all.filter(r => r.d.etapa !== 'cerrado');
    const crit = abiertos.filter(r => r.d.alerta === 'Inmediato'), riesgo = abiertos.filter(r => r.d.alerta === 'Por acumulación');
    const fuera = abiertos.filter(r => r.d.etapa === 'con' && r.d.conCump === 'FUERA DE PLAZO'), sinA = abiertos.filter(r => r.d.responsable === 'Sin asignar');
    const venc = agenda().filter(a => a.cat === 'vencido');
    const P = procesosRows();
    const go = (label, n, attrs, cls) => `<button class="todo ${cls || ''}" ${attrs}><b>${n}</b><span>${label}</span><i>Ver ›</i></button>`;
    const kpi = (ic, n, l, help, cls) => `<div class="card kpi ${cls || ''}"><div class="kic">${IC[ic]}</div><div><div class="n">${n}</div><div class="l">${l} ${tip(help)}</div></div></div>`;
    // Recorrido
    const flow = STAGES.map((s, i) => {
      const act = all.filter(r => r.d.state[s.key] === 'actual').length, cul = all.filter(r => r.d.state[s.key] === 'culminada').length, por = all.length - act - cul, n = all.length || 1;
      const act2 = all.filter(r => r.d.etapa === s.key).length;
      const who = S.users.filter(u => u.stage === s.key).map(u => u.name.split(' ')[0]).join(', ') || '—';
      return `<a class="fstage" href="#/etapa/${s.key}" style="--sc:${colVar(s.key)}"><div class="fs-top"><span class="fs-n">${s.n}</span><b>${s.name}</b></div>
        <div class="fs-num">${act2}</div><div class="fs-sub">expedientes aquí ahora</div>
        <div class="seg" title="${cul} ya pasaron · ${act2} aquí · ${por - (act - act2)} aún no llegan"><span style="width:${cul / n * 100}%;background:var(--f-verde)"></span><span style="width:${act2 / n * 100}%;background:var(--sc)"></span><span style="width:${(n - cul - act2) / n * 100}%"></span></div>
        <div class="fs-leg"><span><i style="background:var(--f-verde)"></i>${cul} listos</span><span><i style="background:var(--sc)"></i>${act2} aquí</span></div>
        <div class="fs-who">${IC.nouser.replace('<svg', '<svg class="mini"')}${esc(who)}</div></a>${i < 4 ? '<span class="arrow" aria-hidden="true">›</span>' : ''}`;
    }).join('');
    // Alertas
    const alertas = {}; all.forEach(r => alertas[r.d.alerta] = (alertas[r.d.alerta] || 0) + 1);
    const order = ['Inmediato', 'Por acumulación', 'Bajo control', 'Cerrado'];
    const legend = order.map(a => `<button class="lg" data-act="gofilter" data-view="clientes" data-k="alerta" data-val="${a}"><i style="background:${ALERT_FILL[a]}"></i><div><b>${ALERT_LABEL[a]}</b> <span class="muted">· ${alertas[a] || 0}</span><div class="small muted">${ALERT_HELP[a]}</div></div></button>`).join('');
    // Cuellos
    const cuello = {}; abiertos.forEach(r => { if (r.d.cuello !== 'N/A') cuello[r.d.cuello] = (cuello[r.d.cuello] || 0) + 1; });
    const maxCu = Math.max(1, ...Object.values(cuello));
    // Carga
    const team = S.users.filter(u => u.stage !== JEFATURA).map(u => ({ u, st: userStats(u) }));
    const maxCa = Math.max(1, sinA.length, ...team.map(t => t.st.cartera));
    const carga = team.map(t => `<a class="cbar" href="#/usuario/${encodeURIComponent(t.u.name)}" style="--sc:${colVar(t.u.stage)}"><span class="cn">${esc(t.u.name)}<small>${STAGE[t.u.stage].name}</small></span><div class="ctrack"><span style="width:${(t.st.cartera - t.st.crit) / maxCa * 100}%"></span><span class="red" style="width:${t.st.crit / maxCa * 100}%"></span></div><b>${t.st.cartera}</b></a>`).join('')
      + `<a class="cbar" href="javascript:void 0" data-act="gofilter" data-view="clientes" data-k="sin" data-val="1"><span class="cn">Sin responsable<small>todas las etapas</small></span><div class="ctrack"><span class="hatch" style="width:${sinA.length / maxCa * 100}%"></span></div><b>${sinA.length}</b></a>`;
    // Proyectos
    const proyectos = uniq(o => o.proyecto);
    const projRows = proyectos.map(p => { const rs = all.filter(r => r.o.proyecto === p); const c = {}; rs.forEach(r => c[r.d.etapa] = (c[r.d.etapa] || 0) + 1); return { p, t: rs.length, c }; }).filter(x => x.t).sort((x, y) => y.t - x.t);
    const maxP = Math.max(1, ...projRows.map(x => x.t));
    const proj = projRows.map(x => `<div class="pbar"><span class="pn">${esc(x.p)}</span><div class="ptrack" style="width:${x.t / maxP * 100}%">${[...STAGES.map(s => [s.key, colVar(s.key), s.name]), ['cerrado', 'var(--f-verde)', 'Cerrado']].map(([k, c, n]) => x.c[k] ? `<i style="flex:${x.c[k]};background:${c}" title="${n}: ${x.c[k]}"></i>` : '').join('')}</div><b>${x.t}</b></div>`).join('');
    const urg = crit.sort((x, y) => (y.d.diasTotal || 0) - (x.d.diasTotal || 0)).slice(0, 6);
    const Pm = indicadores(P, 'Total', rng({}), 0), semDesde = iso(new Date(T.getFullYear(), T.getMonth(), T.getDate() - 7));
    const cerr7 = P.filter(p => p.fin && p.fin >= semDesde && p.st === 'culminada').length;
    const gcol = (v, m) => v >= m ? 'var(--f-verde)' : v >= m * .75 ? 'var(--f-amar)' : 'var(--f-rojo)';
    const gauge = (pct, meta, big, label, sub) => { const v = Math.max(0, Math.min(100, Number(pct) || 0)), R = 38, C = 2 * Math.PI * R; return `<div class="gauge"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${R}" fill="none" stroke-width="11" style="stroke:var(--gris-bg)"/><circle cx="50" cy="50" r="${R}" fill="none" stroke-width="11" stroke-linecap="round" stroke-dasharray="${v / 100 * C} ${C}" transform="rotate(-90 50 50)" style="stroke:${gcol(v, meta)}"/><text x="50" y="56" text-anchor="middle" class="g-big">${big}</text></svg><div><b>${label}</b><span class="small muted">${sub}</span><span class="small" style="color:${gcol(v, meta)}">${v >= meta ? '✔ Meta cumplida' : 'Meta: ' + meta + '%'}</span></div></div>`; };
    const ins = insights(all, abiertos, venc, Pm);
    const apps = homeApps(crit.length, venc.length);
    return `${respaldoAviso()}<div class="hero card"><div><h1>${saludo}, ${esc(nombre)} </h1><p class="muted">${fdate(iso(T))} · ¿Qué quieres hacer?</p><p class="motiva">${esc(motivaHoy())}</p></div>
      <div class="apps">${apps}</div></div>
    <div class="hero card" style="margin-top:14px"><div><b>Lo urgente de hoy</b></div>
      <div class="todos">${go('urgentes', crit.length, 'data-act="gofilter" data-view="clientes" data-k="alerta" data-val="Inmediato"', crit.length ? 'bad' : 'ok')}${go('sin responsable', sinA.length, 'data-act="gofilter" data-view="clientes" data-k="sin" data-val="1"', sinA.length ? 'warn' : 'ok')}${go('seguimientos vencidos', venc.length, 'data-act="goto" data-href="#/agenda"', venc.length ? 'bad' : 'ok')}</div></div>
    <h2 class="sec">Resultados del área ${tip('Eficacia: de lo que ya debía estar terminado, cuánto se terminó. Eficiencia: plazo previsto ÷ días reales de cada caso cerrado. Productividad = eficacia × eficiencia. Basado en ISO 9000 y en la fórmula de Gutiérrez Pulido. Las metas se cambian en Configurar.')}</h2>
    <div class="grid three gauges">${gauge(Pm.eficacia, S.params.metaEficacia, (Pm.eficacia === '' ? '—' : Math.round(Pm.eficacia) + '%'), 'Eficacia', '¿Se terminó lo que tocaba?')}${gauge(Pm.eficiencia, S.params.metaEficiencia, (Pm.eficiencia === '' ? '—' : Math.round(Pm.eficiencia) + '%'), 'Eficiencia', '¿Con cuánto tiempo?')}${gauge(Pm.productividad, metaProd(), (Pm.productividad === '' ? '—' : Math.round(Pm.productividad) + '%'), 'Productividad', `eficacia × eficiencia · meta ${metaProd()} %`)}</div>
    <p class="small muted" style="margin:6px 2px 0">Rendimiento: <b>${cerr7}</b> ${cerr7 === 1 ? 'proceso cerrado' : 'procesos cerrados'} en los últimos 7 días (meta ${S.params.metaSemana}). ${can('v_tiempos') ? '<a href="#/tiempos">Ver el detalle por banco, notaría y equipo →</a>' : ''}</p>
    ${ins.length ? `<h2 class="sec">Mejoras sugeridas ${tip('Ideas automáticas para ganar tiempo, según cómo están hoy los expedientes.')}</h2><div class="grid ucards">${ins.map(x => `<div class="card ins"><i>${x.ic}</i><div><b>${x.t}</b><p class="small muted">${x.d}</p>${x.btn || ''}</div></div>`).join('')}</div>` : ''}
    <details class="more" style="margin-top:14px"><summary>Ver más detalle del área</summary>
    <div class="grid kpis" style="margin-top:12px">
      ${kpi('folder', all.length, 'Expedientes', 'Total de clientes registrados en el CRM.')}${kpi('open', abiertos.length, 'Abiertos', 'Expedientes que todavía no terminan las 5 etapas.')}
      ${kpi('alert', riesgo.length, 'En riesgo', 'Fuera de plazo o con semáforo rojo. Todavía no son urgentes, pero lo serán.', 'warn')}${kpi('late', fuera.length, 'Contratos fuera de plazo', 'Expedientes en Contratos que pasaron el plazo objetivo de ' + S.params.plazo + ' días desde la validación.', 'warn')}</div>
    <h2 class="sec">Recorrido del expediente ${tip('Cada cliente avanza de izquierda a derecha por 5 etapas. Un expediente solo pasa a la siguiente cuando cierra la anterior. Toca una etapa para ver sus clientes.')}</h2>
    <div class="flow">${flow}</div>
    <div class="grid two" style="margin-top:16px">
      <div class="card"><div class="card-h"><h2>¿Cómo van los expedientes? ${tip('Semáforo general. Toca una fila para ver esos clientes.')}</h2></div><div class="card-b donut-wrap">${donut(order.map(a => ({ label: ALERT_LABEL[a], value: alertas[a] || 0, color: ALERT_FILL[a] })), all.length, 'expedientes')}<div class="legend">${legend}</div></div></div>
      <div class="card"><div class="card-h"><h2>¿Dónde se traban? ${tip('Quién o qué está frenando a los expedientes que pasaron su plazo.')}</h2></div><div class="card-b">${Object.keys(cuello).length ? Object.entries(cuello).sort((x, y) => y[1] - x[1]).map(([k, n]) => `<div class="hb2"><span>${CUELLO_LABEL[k] || k}</span><div class="bar"><span style="width:${n / maxCu * 100}%"></span></div><b>${n}</b></div>`).join('') : '<div class="empty">Nada trabado por ahora </div>'}</div></div>
    </div>
    <div class="grid two" style="margin-top:16px">
      <div class="card"><div class="card-h"><h2>Carga por colaborador ${tip('Cuántos expedientes tiene cada persona en su etapa. La parte roja son los urgentes.')}</h2></div><div class="card-b">${carga}</div></div>
      <div class="card"><div class="card-h"><h2>Procesos culminados por mes ${tip('Cuántas etapas se cerraron cada mes, con el color de la etapa.')}</h2></div><div class="card-b">${monthsCols(P)}<div class="mleg">${STAGES.map(s => `<span><i style="background:${colVar(s.key)}"></i>${s.name}</span>`).join('')}</div></div></div>
    </div>
    <h2 class="sec">Para atender primero ${tip('Los expedientes urgentes más antiguos.')}</h2>
    ${urg.length ? `<div class="grid ucards">${urg.map(r => `<a class="card urg" href="#/cliente/${r.o.id}" style="--sc:${colVar(r.d.etapa)}"><div class="u-top">${sbadge(r.d.etapa)}<span class="small muted">${r.d.diasTotal ?? '—'} días</span></div><b>${esc(r.o.cliente)}</b><div class="small muted">${esc(r.o.proyecto || '')} ${esc(r.o.unidad || '')}</div><div class="u-need"><span class="small muted">Qué falta</span>${esc(r.d.siguiente)}</div><div class="small">Responsable: ${r.d.responsable === 'Sin asignar' ? '<span class="badge rojo plain">Sin asignar</span>' : esc(r.d.responsable)}</div></a>`).join('')}</div>` : '<div class="card"><div class="empty">No hay expedientes urgentes. ¡Buen trabajo! </div></div>'}
    <h2 class="sec">Expedientes por proyecto ${tip('Cada barra muestra en qué etapa está cada cliente del proyecto.')}</h2>
    <div class="card"><div class="card-b">${proj}<div class="mleg" style="margin-top:12px">${STAGES.map(s => `<span><i style="background:${colVar(s.key)}"></i>${s.name}</span>`).join('')}<span><i style="background:var(--f-verde)"></i>Cerrado</span></div></div></div>
    </details>
    <p style="margin-top:18px">${can('v_equipo') ? '<a href="#/usuarios">Ver detalle del equipo ›</a> · ' : ''}<a href="#/ayuda">¿Cómo funciona este CRM? ›</a></p>`;
  }
  function homeApps(nCrit, nVenc) {
    const t = (href, ic, l, n, cls) => `<a class="tile ${cls || ''}" href="${href}"><i>${ic}</i><span>${l}</span>${n ? `<em>${n}</em>` : ''}</a>`;
    const bt = (act, ic, l) => `<button class="tile" data-act="${act}"><i>${ic}</i><span>${l}</span></button>`;
    return [can('v_mi') && t('#/mi', '', 'Mi día', nCrit || '', 'hot'), can('v_clientes') && t('#/cobrar', '', 'A quién cobrar'), can('a_import') && `<button class="tile" data-act="evolta-sync" data-drop="evolta" title="Toca para elegir los archivos o arrástralos aquí"><i></i><span>Actualizar desde Evolta</span></button>`, can('a_newop') && bt('newop', '➕', 'Nuevo cliente')].filter(Boolean).join('');
  }
  function insights(all, abiertos, venc, Pm) {
    const out = [], sinA = abiertos.filter(r => r.d.responsable === 'Sin asignar').length;
    if (sinA && can('a_tomar')) out.push({ ic: '', t: `${sinA} expedientes sin responsable`, d: 'Repártelos de forma pareja con un toque. Nadie debería quedarse esperando.', btn: '<button class="btn pri sm" data-act="autoassign">Repartir automáticamente</button>' });
    const cu = {}; abiertos.forEach(r => { if (r.d.cuello !== 'N/A') cu[r.d.cuello] = (cu[r.d.cuello] || 0) + 1; });
    const top = Object.entries(cu).sort((x, y) => y[1] - x[1])[0];
    if (top) out.push({ ic: '', t: `Mayor traba: ${CUELLO_LABEL[top[0]] || top[0]}`, d: `${top[1]} expedientes pasaron su plazo por este motivo. Conviene una reunión o llamada de escalamiento esta semana.` });
    const team = S.users.filter(u => u.stage !== JEFATURA).map(u => ({ u, c: userStats(u).cartera }));
    for (const s of STAGES) { const g = team.filter(t => t.u.stage === s.key); if (g.length > 1) { const hi = g.reduce((m, x) => x.c > m.c ? x : m), lo = g.reduce((m, x) => x.c < m.c ? x : m); if (hi.c - lo.c >= 4 && hi.c >= lo.c * 2) { out.push({ ic: '', t: `Carga despareja en ${s.name}`, d: `${hi.u.name.split(' ')[0]} tiene ${hi.c} y ${lo.u.name.split(' ')[0]} tiene ${lo.c}. Equilibrar acelera el cierre.` }); break; } } }
    if (venc.length) out.push({ ic: '', t: `${venc.length} compromisos vencidos`, d: 'Hay clientes esperando una respuesta. Ciérralos o reprograma la fecha.', btn: '<a class="btn sm" href="#/agenda">Ver agenda</a>' });
    if (Pm.venc) out.push({ ic: '', t: `${Pm.venc} procesos en curso fuera de plazo`, d: 'Prioriza estos primero: son los que más bajan la eficiencia del área.', btn: '<a class="btn sm" href="#/mi">Ir a Mi día</a>' });
    return out.slice(0, 4);
  }
  /* ---- Mi día: la cola de trabajo de la persona ---- */
  function vMiDia() {
    const me = user(S.actor), k = me.stage, T0 = new Date(today()).getTime();
    const hoy = S.log.filter(l => l.usuario === S.actor && l.ts >= T0).length + S.seguimientos.filter(s => s.usuario === S.actor && s.ts >= T0).length;
    const ord = { Inmediato: 0, 'Por acumulación': 1, 'Bajo control': 2 };
    const all = rows().filter(r => r.d.etapa !== 'cerrado');
    const mine = (k === JEFATURA ? all.filter(r => r.d.alerta !== 'Bajo control') : all.filter(r => r.d.state[k] === 'actual' && r.d.owner[k] === S.actor))
      .sort(SMART.has(k) ? (x, y) => urgencia(x) < urgencia(y) ? -1 : urgencia(x) > urgencia(y) ? 1 : (ord[x.d.alerta] ?? 3) - (ord[y.d.alerta] ?? 3) // Contratos: primero el desembolso más cercano
        : (x, y) => (ord[x.d.alerta] ?? 3) - (ord[y.d.alerta] ?? 3) || (y.d.diasTotal || 0) - (x.d.diasTotal || 0));
    const desTxt = (r) => { const e = desembolsoEsperado(r.o, null, r.d); if (!e.fecha) return '';
      if (e.orig) return ` · <span class="cl-wait">pasó la fecha estimada de desembolso (${fdate(e.orig)})</span>`;
      const n = diff(pd(e.fecha), today());
      return ` · <span class="${n <= 15 ? 'cl-wait' : ''}">desembolso ${n < 0 ? `vencido hace ${-n} d` : n === 0 ? 'hoy' : `en ${n} días`} (${e.tipo.toLowerCase()})</span>`; };
    const ag = agenda(S.actor).filter(x => x.cat === 'vencido' || x.cat === 'hoy' || (x.bf && x.cat === 'semana'));
    const st = k !== JEFATURA && STAGE[k].ownerKey ? STAGE[k] : null;
    const pool = st ? all.filter(r => r.d.state[k] === 'actual' && r.d.owner[k] === 'Sin asignar') : [];
    const meta = S.params.metaDia || 8, pct = Math.min(100, hoy / meta * 100), R = 38, C = 2 * Math.PI * R;
    const card = (r) => { const sk = k === JEFATURA ? r.d.etapa : k, items = r.d.check[sk] || [], i = items.findIndex(x => !x.done), it = items[i];
      const main = it && (it.choose || (it.set && can('a_pasos'))) ? `<button class="btn pri" data-act="step" data-op="${r.o.id}" data-s="${sk}" data-i="${i}">✓ ${esc(it.label)}</button>` : `<a class="btn pri" href="#/cliente/${r.o.id}">${it ? esc(it.label) : 'Abrir'} ›</a>`;
      return `<div class="card midia" style="--sc:${colVar(sk)}"><div class="u-top">${sbadge(sk)}${alertBadge(r.d.alerta)}</div><a href="#/cliente/${r.o.id}"><b>${esc(r.o.cliente)}</b></a><div class="small muted">${esc(r.o.proyecto || '')} ${esc(r.o.unidad || '')} · ${r.d.diasTotal ?? '—'} días${k === JEFATURA ? ' · ' + esc(r.d.responsable) : ''}${SMART.has(k) ? desTxt(r) : ''}</div>
        <div class="m-act">${main}<button class="btn" data-act="quickseg" data-op="${r.o.id}" data-t="Llamada" title="Anotar llamada">Llamé</button><button class="btn" data-act="quickseg" data-op="${r.o.id}" data-t="WhatsApp" title="Anotar WhatsApp">WhatsApp</button></div></div>`; };
    return `<div class="hero card"><div><h1>Mi día</h1><p class="muted">${esc(S.actor)} · ${k === JEFATURA ? 'Lo que necesita tu atención' : SMART.has(k) ? 'Tus expedientes, del desembolso más cercano al más lejano' : 'Tus expedientes, del más urgente al menos urgente'}</p></div>
      <div class="gauge mini"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${R}" fill="none" stroke-width="12" style="stroke:var(--gris-bg)"/><circle cx="50" cy="50" r="${R}" fill="none" stroke-width="12" stroke-linecap="round" stroke-dasharray="${pct / 100 * C} ${C}" transform="rotate(-90 50 50)" style="stroke:${pct >= 100 ? 'var(--f-verde)' : 'var(--accent)'}"/><text x="50" y="57" text-anchor="middle" class="g-big">${hoy}</text></svg><div><b>Acciones de hoy</b><span class="small muted">Meta: ${meta}</span></div></div></div>
    ${(() => { const L = laboresDe(S.actor, T0, T0 + 864e5), nc = new Set(L.map(a => a.op).filter(Boolean)).size, lg = L.filter(a => a.tipo === 'Logro').length;
      return `<div class="card lab-mini"><div><b>Hoy llevas ${L.length} ${L.length === 1 ? 'acción' : 'acciones'}</b> en ${nc} ${nc === 1 ? 'cliente' : 'clientes'}${lg ? ` · ${lg} ${lg === 1 ? 'logro' : 'logros'}` : ''}</div><a class="btn sm" href="#/labores">Ver mi resumen del día</a></div>`; })()}
    ${faltaHtml()}
    ${ag.length ? `<h2 class="sec">Compromisos para hoy <span class="badge rojo plain">${ag.length}</span></h2><div class="card"><div class="card-b">${ag.slice(0, 6).map(x => { const o = getOp(x.opId); return `<div class="agrow"><div><b>${o ? esc(o.cliente) : esc(x.opId)}</b><div class="small muted">${x.cat === 'vencido' ? 'Venció ' : x.cat === 'hoy' ? 'Hoy · ' : 'Pronto · '}${fdate(x.fCompromiso)} · ${esc(x.proxima || x.nota)}</div></div>${x.bf ? `<button class="btn sm" data-act="bf-reabrir" data-op="${x.opId}">Reabrir</button>` : `<button class="btn sm" data-act="seg-done" data-id="${x.id}">✓ Cumplido</button>`}</div>`; }).join('')}</div></div>` : ''}
    ${(() => { // jefatura: cierres firmados que esperan V°B° · responsable: sus cierres observados
      const ing = S.ops.filter(o => pendienteIngreso(o) && (isJefe() ? o.aprob.estado === 'pendiente' : o.aprob.por === S.actor));
      const ingHtml = ing.length ? `<h2 class="sec">${isJefe() ? 'Clientes nuevos por aprobar' : 'Mis clientes ingresados'} <span class="badge amar plain">${ing.length}</span></h2><div class="card"><div class="card-b">${ing.map(o => `<div class="agrow"><div><a href="#/cliente/${o.id}"><b>${esc(o.cliente)}</b></a> <span class="small muted">${esc(o.proyecto || '')} ${esc(o.unidad || '')}</span><div class="small muted">${o.aprob.estado === 'observado' ? `↩Observado: ${esc(o.aprob.obs.motivo)}` : `${isJefe() ? `Ingresado por ${esc(o.aprob.nombre || o.aprob.por)} · ` : 'Esperando V°B° · '}${fechaHora(o.aprob.ts)}`}</div></div>${isJefe() ? `<button class="btn sm pri" data-act="ing-ok" data-op="${o.id}">V°B°</button> <a class="btn sm" href="#/cliente/${o.id}">Revisar</a>` : `<a class="btn sm" href="#/cliente/${o.id}">Abrir</a>`}</div>`).join('')}</div></div>` : '';
      const vb = isJefe() ? pendientesVB() : [], obs = S.ops.flatMap(o => Object.entries(o.cierres || {}).filter(([, c]) => c.estado === 'observado' && c.firma.por === S.actor).map(([k, c]) => ({ o, k, c })));
      const row = (x, extra) => `<div class="agrow"><div><a href="#/cliente/${x.o.id}"><b>${esc(x.o.cliente)}</b></a> ${sbadge(x.k)}<div class="small muted">${extra}</div></div><a class="btn sm pri" href="#/cliente/${x.o.id}">Revisar ›</a></div>`;
      return ingHtml + (vb.length ? `<h2 class="sec">Cierres por dar V°B° <span class="badge amar plain">${vb.length}</span></h2><div class="card"><div class="card-b">${vb.map(x => row(x, `Firmado por ${esc(x.c.firma.nombre || fullName(x.c.firma.por))} · ${fechaHora(x.c.firma.ts)}`)).join('')}</div></div>` : '')
        + (obs.length ? `<h2 class="sec">Cierres observados por jefatura <span class="badge rojo plain">${obs.length}</span></h2><div class="card"><div class="card-b">${obs.map(x => row(x, `↩${esc(x.c.obs.por)}: ${esc(x.c.obs.motivo)}`)).join('')}</div></div>` : '');
    })()}
    <h2 class="sec">Por atender <span class="muted small">(${mine.length})</span></h2>
    ${mine.length ? `<div class="grid ucards">${mine.slice(0, 18).map(card).join('')}</div>${mine.length > 18 ? `<p class="small muted">Mostrando 18 de ${mine.length}. Ve el resto en <a href="#/${st ? 'etapa/' + k : 'clientes'}">${st ? 'tu etapa' : 'Clientes'}</a>.</p>` : ''}` : '<div class="card"><div class="empty">¡Todo al día! No tienes expedientes pendientes.</div></div>'}
    ${pool.length && can('a_tomar') ? `<h2 class="sec">Sin responsable en ${st.name} <span class="muted small">(${pool.length})</span></h2><div class="card"><div class="card-b">${pool.slice(0, 5).map(r => `<div class="agrow"><div><b>${esc(r.o.cliente)}</b><div class="small muted">${esc(r.d.siguiente)}</div></div><button class="btn sm pri" data-act="tomar" data-op="${r.o.id}" data-u="${esc(S.actor)}">Tomar</button></div>`).join('')}${pool.length > 5 ? `<p class="small muted">Y ${pool.length - 5} más. </p>` : ''}<button class="btn" data-act="autoassign">Repartir todos entre el equipo</button></div></div>` : (k === JEFATURA && can('a_tomar') ? `<div style="margin-top:16px"><button class="btn" data-act="autoassign">Repartir expedientes sin responsable</button></div>` : '')}`;
  }
  /* ---- Resumen de labores: lo que cada persona hizo en el día ---- */
  const LOGRO = { cierre: 'Culminó la etapa', ingreso: 'V°B° de ingreso', clausula: 'Cláusula adicional generada', carta_notarial: 'Carta notarial generada', acta: 'Acta de entrega', cargo: 'Cargo de entrega de documentos', constancia: 'Constancia de cierre', devolucion: '↩Devolución gestionada', minuta: 'Minuta cargada', evolta: 'Estado de cuenta Evolta cargado', cliente: '➕ Cliente nuevo' };
  const verOtrosLab = () => isJefe(); // cada asistente ve sus labores; la jefatura ve a todo el equipo
  function laboresDe(name, T0, T1) { // name vacío = todo el equipo
    const u = name && user(name), ns = name ? [name, ...((u && u.antes) || [])] : null, out = [];
    S.log.filter(l => l.ts >= T0 && l.ts < T1 && (!ns || ns.includes(l.usuario)) && !/^(permiso|usuario_|restauracion)/.test(l.campo)).forEach(l => {
      const lab = FIELD_LABEL[l.campo] || l.campo, lg = LOGRO[l.campo] || (l.campo === 'cotejo_' || /^cotejo/.test(l.campo) ? 'Cotejo realizado' : '');
      const extra = String(l.despues ?? '').replace(/^(true|Word generado|Estado de cuenta cargado|Minuta cargada)\s*·?\s*/i, '');
      const txt = lg ? `${lg}${extra ? ' · ' + extra : ''}`
        : (l.despues === '' || l.despues == null) ? `Borró ${lab}` : (l.antes === '' || l.antes == null) ? `Registró ${lab}: ${fmtVal(l.campo, l.despues)}` : `Cambió ${lab}: ${fmtVal(l.campo, l.antes)} → ${fmtVal(l.campo, l.despues)}`;
      out.push({ ts: l.ts, op: l.opId, usuario: l.usuario, etapa: l.etapa, tipo: lg ? 'Logro' : 'Dato', txt });
    });
    S.seguimientos.filter(x => x.ts >= T0 && x.ts < T1 && (!ns || ns.includes(x.usuario))).forEach(x => out.push({ ts: x.ts, op: x.opId, usuario: x.usuario, etapa: x.etapa, tipo: 'Seguimiento', txt: `${x.tipo === 'Llamada' ? '' : x.tipo === 'WhatsApp' ? '' : ''} ${x.tipo}: ${x.nota}${x.proxima ? ' — Próximo paso: ' + x.proxima : ''}` }));
    return out.sort((a, b) => a.ts - b.ts);
  }
  const horaDe = (ts) => new Date(ts).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
  function laboresDatos() {
    const F = flt('labores', { dia: '', u: S.actor }), dia = F.dia || iso(today()), quien = verOtrosLab() ? F.u : S.actor;
    const T0 = new Date(dia + 'T00:00:00').getTime(), its = laboresDe(quien, T0, T0 + 864e5);
    const res = (L) => ({ n: L.length, cli: new Set(L.map(a => a.op).filter(Boolean)).size, logros: L.filter(a => a.tipo === 'Logro').length, seg: L.filter(a => a.tipo === 'Seguimiento').length, datos: L.filter(a => a.tipo === 'Dato').length, ini: L[0] ? L[0].ts : 0, fin: L.length ? L[L.length - 1].ts : 0 });
    const equipo = quien ? [] : S.users.filter(u => !u.baja).map(u => { const L = its.filter(a => a.usuario === u.name || (u.antes || []).includes(a.usuario)); return { u, ...res(L) }; }).sort((a, b) => b.n - a.n);
    const porCli = []; its.forEach(a => { let g = porCli.find(x => x.op === a.op); if (!g) porCli.push(g = { op: a.op, its: [] }); g.its.push(a); });
    return { F, dia, quien, its, r: res(its), equipo, porCli, meta: +S.params.metaDia || 8 };
  }
  function vLabores() {
    const F = flt('labores', { dia: '', u: S.actor }), id = 'rg-lab', otros = verOtrosLab();
    const build = () => {
      const L = laboresDatos(), r = L.r, quienTxt = L.quien ? esc(L.quien) : 'Todo el equipo', hoy = L.dia === iso(today());
      const tile = (n, l, c) => `<div class="kpi"><div class="n ${c || ''}">${n}</div><div class="small muted">${l}</div></div>`;
      const pct = L.quien ? Math.min(100, Math.round(r.n / L.meta * 100)) : null;
      const frase = !r.n ? `${hoy ? 'Hoy' : 'Ese día'} ${L.quien ? 'no hay' : 'el equipo no tiene'} labores registradas${hoy ? ' todavía' : ''}.`
        : `${hoy ? 'Hoy' : 'El ' + fdate(L.dia)}, ${L.quien ? quienTxt : 'el equipo'} realizó <b>${r.n} ${r.n === 1 ? 'acción' : 'acciones'}</b> en <b>${r.cli} ${r.cli === 1 ? 'cliente' : 'clientes'}</b>${r.logros ? `, con <b>${r.logros} ${r.logros === 1 ? 'logro' : 'logros'}</b>` : ''}, entre las ${horaDe(r.ini)} y las ${horaDe(r.fin)}.`;
      const logros = L.its.filter(a => a.tipo === 'Logro');
      const cliNom = (op) => { const o = getOp(op); return o ? `<a href="#/cliente/${o.id}"><b>${esc(o.cliente)}</b></a> <span class="small muted">${esc(o.proyecto || '')} ${esc(o.unidad || '')}</span>` : `<b>${esc(op || 'General')}</b>`; };
      const pend = L.quien ? agenda(L.quien).filter(x => x.cat === 'vencido' || x.cat === 'hoy') : [];
      return `<div class="lab-frase card"><div>${frase}</div>${pct != null ? `<div class="lab-meta"><div class="small muted">Meta del día: ${L.meta} acciones</div><div class="lab-bar"><i style="width:${pct}%;background:${pct >= 100 ? 'var(--verde)' : pct >= 50 ? 'var(--accent)' : 'var(--amar)'}"></i></div><div class="small"><b>${pct}%</b>${pct >= 100 ? ' ¡Meta cumplida!' : ''}</div></div>` : ''}</div>
        <div class="kpis ops-kpis">${tile(r.n, 'Acciones realizadas')}${tile(r.cli, 'Clientes atendidos')}${tile(r.logros, 'Logros (etapas culminadas y documentos)', r.logros ? 'txt-verde' : '')}${tile(r.seg, 'Seguimientos (llamadas, WhatsApp, notas)')}${tile(r.datos, 'Datos registrados o corregidos')}</div>
        ${L.equipo.length ? `<div class="card tp-card"><div class="card-h"><h2>Labores por colaborador</h2><span class="small muted">Haz clic en un nombre para ver su detalle</span></div><div class="ops-tw">${tbl(id + '-eq', [
          { h: 'Colaborador', f: x => `<a href="#" data-act="lab-u" data-u="${esc(x.u.name)}">${esc(x.u.name)}</a>`, s: x => x.u.name }, { h: 'Etapa', f: x => x.u.stage === JEFATURA ? 'Jefatura' : sbadge(x.u.stage), s: x => x.u.stage },
          { h: 'Acciones', cls: 'r', f: x => x.n ? `<b>${x.n}</b>` : '<span class="badge amar plain">Sin labores registradas</span>', s: x => x.n }, { h: 'Clientes', cls: 'r', f: x => x.cli, s: x => x.cli },
          { h: 'Logros', cls: 'r', f: x => x.logros ? `<span class="badge verde plain">${x.logros}</span>` : '0', s: x => x.logros }, { h: 'Seguimientos', cls: 'r', f: x => x.seg, s: x => x.seg },
          { h: 'Meta del día', cls: 'r', f: x => `${Math.min(100, Math.round(x.n / L.meta * 100))}%`, s: x => x.n }, { h: 'Horario', f: x => x.n ? `${horaDe(x.ini)} – ${horaDe(x.fin)}` : '—', s: x => x.ini }], L.equipo)}</div></div>` : ''}
        ${logros.length ? `<h2 class="sec">Logros del día <span class="muted small">(${logros.length})</span></h2><div class="card"><div class="card-b lab-logros">${logros.map(a => `<div class="agrow"><div>${esc(a.txt)}<div class="small muted">${horaDe(a.ts)} · ${a.op ? (getOp(a.op) ? esc(getOp(a.op).cliente) : esc(a.op)) : ''}${L.quien ? '' : ' · ' + esc(a.usuario)}</div></div>${STAGE[a.etapa] ? sbadge(a.etapa) : ''}</div>`).join('')}</div></div>` : ''}
        <h2 class="sec">Qué se hizo en cada cliente <span class="muted small">(${L.porCli.length})</span></h2>
        ${L.porCli.length ? `<div class="lab-clis">${L.porCli.map(g => `<div class="card lab-cli"><div class="card-b"><div>${cliNom(g.op)} <span class="badge plain gris">${g.its.length} ${g.its.length === 1 ? 'acción' : 'acciones'}</span></div><ul class="lab-ul">${g.its.map(a => `<li class="${a.tipo === 'Logro' ? 'lg' : ''}"><span class="h">${horaDe(a.ts)}</span><span>${esc(a.txt)}${L.quien ? '' : ` <span class="small muted">· ${esc(a.usuario)}</span>`}</span></li>`).join('')}</ul></div></div>`).join('')}</div>`
          : `<div class="card"><div class="empty">Sin labores registradas ${hoy ? 'hoy' : 'ese día'}. Todo lo que se registre en el CRM (datos, pasos, seguimientos y documentos) aparece aquí con su hora.</div></div>`}
        ${pend.length ? `<h2 class="sec">Queda pendiente <span class="badge rojo plain">${pend.length}</span></h2><div class="card"><div class="card-b">${pend.slice(0, 8).map(x => { const o = getOp(x.opId); return `<div class="agrow"><div><b>${o ? esc(o.cliente) : esc(x.opId)}</b><div class="small muted">${x.cat === 'vencido' ? 'Venció ' : 'Hoy · '}${fdate(x.fCompromiso)} · ${esc(x.proxima || x.nota || '')}</div></div>${o ? `<a class="btn sm" href="#/cliente/${o.id}">Abrir ›</a>` : ''}</div>`; }).join('')}</div></div>` : ''}`;
    };
    return `${pageHead('Resumen de labores', otros ? 'Lo que hizo cada persona del equipo en el día: acciones, clientes atendidos y logros.' : 'Lo que hiciste en el día: acciones, clientes atendidos y logros. Sirve para tu reporte diario.', `<button class="btn" data-act="lab-excel">Excel</button> <button class="btn pri" data-act="lab-pdf">Informe del día (PDF)</button>`,
      'Se arma solo con lo que registras en el CRM: cada dato, paso, seguimiento y documento queda con tu nombre y la hora. <b>Logro</b> = etapa culminada o documento generado (cláusula, carta, acta, cargo, constancia, devolución). La meta de acciones por día se cambia en Configurar.')}
    <div class="filters lab-f"><button class="btn sm" data-act="lab-dia" data-d="-1" title="Día anterior">‹</button><input type="date" value="${esc(F.dia || iso(today()))}" data-f="labores" data-k="dia" data-r="${id}"><button class="btn sm" data-act="lab-dia" data-d="1" title="Día siguiente">›</button> <button class="btn sm" data-act="lab-dia" data-d="0">Hoy</button>
      ${otros ? `<select data-f="labores" data-k="u" data-r="${id}"><option value="">Todo el equipo</option>${S.users.filter(u => !u.baja).map(u => `<option ${F.u === u.name ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>` : `<span class="small muted">${esc(S.actor)}</span>`}</div>
    ${region(id, build)}`;
  }
  function laboresExcel() {
    const L = laboresDatos(), wb = XLSX.utils.book_new();
    const add = (n, d) => { const ws = XLSX.utils.json_to_sheet(d.length ? d : [{ 'Sin datos': '' }]); ws['!cols'] = Object.keys(d[0] || { x: 1 }).map(h => ({ wch: h === 'Detalle' ? 70 : Math.max(12, h.length + 4) })); XLSX.utils.book_append_sheet(wb, ws, n); };
    add('Resumen', [...(L.quien ? [{ Colaborador: L.quien, ...L.r }] : L.equipo.map(x => ({ Colaborador: x.u.name, ...x }))).map(x => ({ Fecha: fdate(L.dia), Colaborador: x.Colaborador, Acciones: x.n, 'Clientes atendidos': x.cli, Logros: x.logros, Seguimientos: x.seg, 'Datos registrados': x.datos, 'Meta del día (%)': Math.min(100, Math.round(x.n / L.meta * 100)), 'Primera acción': x.ini ? horaDe(x.ini) : '', 'Última acción': x.fin ? horaDe(x.fin) : '' }))]);
    add('Detalle', L.its.map(a => { const o = getOp(a.op) || {}; return { Fecha: fdate(L.dia), Hora: horaDe(a.ts), Colaborador: a.usuario, Cliente: o.cliente || a.op || '', Proyecto: o.proyecto || '', Unidad: o.unidad || '', Etapa: STAGE[a.etapa] ? STAGE[a.etapa].name : '', Tipo: a.tipo, Detalle: a.txt }; }));
    XLSX.writeFile(wb, `Resumen_de_labores_${L.quien ? L.quien.replace(/\s+/g, '_') + '_' : 'equipo_'}${L.dia}.xlsx`); toast('Excel generado');
  }
  function laboresPdf() {
    const L = laboresDatos(), r = L.r, quien = L.quien || 'Todo el equipo';
    const cli = (op) => { const o = getOp(op); return o ? `${esc(o.cliente)} <span class="m">${esc(o.proyecto || '')} ${esc(o.unidad || '')}</span>` : esc(op || 'General'); };
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Resumen de labores · ${esc(quien)} · ${fdate(L.dia)}</title><style>
      @page{size:A4 portrait;margin:10mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      body{font:11px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#17302d;margin:0;padding:16px;background:#fff}.pg{max-width:190mm;margin:0 auto;display:grid;gap:12px}
      .hd{background:#0f6f6a;color:#fff;border-radius:12px;padding:14px 18px}.hd small{display:block;opacity:.85;font-size:10px;letter-spacing:.08em;text-transform:uppercase}.hd h1{margin:2px 0 0;font-size:20px}.hd p{margin:3px 0 0;opacity:.9}
      .ks{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}.k{border:1px solid #dfe7e5;border-radius:10px;padding:8px 10px}.k b{display:block;font-size:20px}.k span{color:#5d716e;font-size:9.5px}
      h2{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#0f6f6a;margin:0 0 6px}.bx{border:1px solid #dfe7e5;border-radius:12px;padding:10px 14px;break-inside:avoid}
      table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #e7ecea;vertical-align:top}th{font-size:9.5px;color:#5d716e;text-transform:uppercase}
      .m{color:#5d716e}.lg{color:#1c8658;font-weight:600}.c{margin:8px 0 2px;font-weight:700}ul{margin:0;padding-left:16px}li{margin:1px 0}
      .ft{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;border-top:2px solid #0f6f6a;padding-top:8px;font-size:9.5px;color:#5d716e}.sig{text-align:center;min-width:160px}.sig div{border-top:1px solid #17302d;margin-top:30px;padding-top:3px;color:#17302d}
      .np{background:#fff8e1;border:1px solid #f0d58a;padding:8px;border-radius:6px}@media print{body{padding:0}.np{display:none}}</style></head><body>
      <p class="np">Para guardarlo como PDF elige <b>"Guardar como PDF"</b> en Destino de la ventana de impresión.</p><div class="pg">
      <div class="hd"><small>Área de Contratos y Cobranzas presenta</small><h1>Resumen de labores del día</h1><p>${esc(quien)} · ${fdate(L.dia)}</p></div>
      <div class="ks"><div class="k"><b>${r.n}</b><span>Acciones realizadas</span></div><div class="k"><b>${r.cli}</b><span>Clientes atendidos</span></div><div class="k"><b>${r.logros}</b><span>Logros</span></div><div class="k"><b>${r.seg}</b><span>Seguimientos</span></div><div class="k"><b>${r.n ? horaDe(r.ini) + '–' + horaDe(r.fin) : '—'}</b><span>Horario de labores</span></div></div>
      ${L.equipo.length ? `<div class="bx"><h2>Labores por colaborador</h2><table><tr><th>Colaborador</th><th>Acciones</th><th>Clientes</th><th>Logros</th><th>Seguimientos</th><th>Meta del día</th><th>Horario</th></tr>${L.equipo.map(x => `<tr><td>${esc(x.u.name)}</td><td><b>${x.n}</b></td><td>${x.cli}</td><td>${x.logros}</td><td>${x.seg}</td><td>${Math.min(100, Math.round(x.n / L.meta * 100))}%</td><td>${x.n ? horaDe(x.ini) + ' – ' + horaDe(x.fin) : 'Sin labores registradas'}</td></tr>`).join('')}</table></div>` : ''}
      ${r.logros ? `<div class="bx"><h2>Logros del día</h2><ul>${L.its.filter(a => a.tipo === 'Logro').map(a => `<li class="lg">${horaDe(a.ts)} · ${esc(a.txt)} — ${cli(a.op)}${L.quien ? '' : ' · ' + esc(a.usuario)}</li>`).join('')}</ul></div>` : ''}
      <div class="bx"><h2>Detalle por cliente</h2>${L.porCli.length ? L.porCli.map(g => `<div class="c">${cli(g.op)}</div><ul>${g.its.map(a => `<li class="${a.tipo === 'Logro' ? 'lg' : ''}">${horaDe(a.ts)} · ${esc(a.txt)}${L.quien ? '' : ` <span class="m">· ${esc(a.usuario)}</span>`}</li>`).join('')}</ul>`).join('') : '<p class="m">Sin labores registradas ese día.</p>'}</div>
      <div class="ft"><div><b style="color:#17302d">Área de Contratos y Cobranzas · Grupo MG</b><br>Generado desde el CRM el ${new Date().toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}. Cada acción queda registrada con el nombre de quien la hizo y su hora.</div>
        <div style="display:flex;gap:24px">${L.quien ? `<div class="sig"><div>${esc(fullName(L.quien))}</div></div>` : ''}<div class="sig"><div>Jefatura del Área de Contratos y Cobranzas</div></div></div></div></div></body></html>`;
    const w = window.open('', '_blank'); if (!w) return toast('Permite las ventanas emergentes para generar el informe');
    w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 500);
  }
  /* ---- Uso de campos: qué casillas se llenan y cuáles no (para decidir qué simplificar) ---- */
  const CAMPO_GRUPOS = [['gen', 'Datos generales'], ['cob', 'Cobranzas'], ['con', 'Contratos'], ['fin', 'Finanzas'], ['for', 'Formalización'], ['pos', 'Postventa']];
  function usoCampos() {
    const rs = rows(), hace30 = Date.now() - 30 * 864e5, ed = new Map(), ult = new Map();
    S.log.forEach(l => { if (l.ts >= hace30) ed.set(l.campo, (ed.get(l.campo) || 0) + 1); if (!ult.get(l.campo) || l.ts > ult.get(l.campo)) ult.set(l.campo, l.ts); });
    const out = [];
    CAMPO_GRUPOS.forEach(([key, nombre]) => {
      const base = key === 'gen' ? rs : rs.filter(r => r.d.state[key] && r.d.state[key] !== 'porllegar'), esc0 = CRM.ESENCIAL[key];
      (FIELDS[key] || []).forEach(f => {
        const llenos = base.filter(r => filled(r.o[f.k])).length, pct = base.length ? Math.round(llenos * 100 / base.length) : null, visible = !esc0 || esc0.includes(f.k);
        const nivel = pct == null ? 'nd' : pct >= 80 ? 'alto' : pct >= 40 ? 'medio' : pct > 0 ? 'bajo' : 'cero';
        const sug = base.length < 10 ? 'Pocos casos' : !visible && pct >= 60 ? 'Subirlo a visibles' : visible && nivel === 'cero' ? 'Candidato a quitar' : visible && nivel === 'bajo' ? 'Candidato a "Más datos"' : !visible && nivel === 'cero' ? 'Candidato a quitar' : '—';
        out.push({ grupo: nombre, key, k: f.k, campo: f.l, base: base.length, llenos, pct, nivel, visible, ed: ed.get(f.k) || 0, ult: ult.get(f.k) || 0, sug });
      });
    });
    return out;
  }
  function vCampos() {
    const F = flt('campos', { g: '', sol: '' }), id = 'rg-campos';
    const build = () => {
      const all = usoCampos(), L = all.filter(x => (!F.g || x.key === F.g) && (!F.sol || /candidato/.test(x.sug)));
      const nCasos = rows().length, vis = all.filter(x => x.visible).length, cand = all.filter(x => /candidato/.test(x.sug)).length, cero = all.filter(x => x.nivel === 'cero' && x.base >= 10).length;
      const tile = (n, l, c) => `<div class="kpi"><div class="n ${c || ''}">${n}</div><div class="small muted">${l}</div></div>`;
      const nivelB = (x) => ({ alto: `<span class="badge verde">${x.pct}%</span>`, medio: `<span class="badge amar">${x.pct}%</span>`, bajo: `<span class="badge rojo plain">${x.pct}%</span>`, cero: '<span class="badge rojo">0%</span>', nd: '<span class="muted">—</span>' })[x.nivel];
      return `${nCasos < 30 ? `<div class="ev-falta">Hoy hay <b>${nCasos}</b> clientes. Para decidir con seguridad conviene esperar a tener 30 o más y revisar este reporte otra vez en 2 o 3 semanas.</div>` : ''}
        <div class="kpis ops-kpis">${tile(all.length, 'Campos en total')}${tile(vis, 'Visibles en la ficha')}${tile(all.length - vis, 'En "Más datos (opcional)"')}${tile(cand, 'Candidatos a simplificar', cand ? 'txt-amar' : '')}${tile(cero, 'Sin uso (con 10+ casos)', cero ? 'txt-rojo' : '')}</div>
        <div class="card tp-card"><div class="card-h"><h2>Uso de cada campo</h2><span class="small muted">% de clientes que lo tienen lleno, sobre los que ya llegaron a esa etapa</span></div><div class="ops-tw">${tbl(id + '-t', [
          { h: 'Etapa', f: x => esc(x.grupo), s: x => x.grupo }, { h: 'Campo', f: x => `<b>${esc(x.campo)}</b>`, s: x => x.campo },
          { h: 'En la ficha', f: x => x.visible ? 'Visible' : '<span class="muted">Más datos</span>', s: x => x.visible ? 1 : 0 },
          { h: '% lleno', cls: 'r nowrap', f: x => `${nivelB(x)} <span class="small muted">${x.base ? x.llenos + ' de ' + x.base : ''}</span>`, s: x => x.pct ?? -1 },
          { h: 'Editado (30 d)', cls: 'r', f: x => x.ed, s: x => x.ed },
          { h: 'Qué hacer', f: x => x.sug === '—' ? '<span class="muted">—</span>' : esc(x.sug), s: x => x.sug }], L, 'No hay campos con ese filtro.')}</div></div>`;
    };
    return `${pageHead('Uso de campos', 'Qué casillas del CRM se llenan y cuáles no, para quitar pasos que no sirven.', `<button class="btn" data-act="campos-excel">Excel</button>`,
      '<b>% lleno</b> = clientes que tienen el dato, sobre los que ya llegaron a esa etapa. <b>Ediciones</b> = veces que se llenó o corrigió en los últimos 30 días. Un % bajo es normal en datos que solo aplican a algunos casos (bien futuro, carta fianza). Nada se borra al ocultarlo: pasa a "Más datos (opcional)". La decisión final es tuya.')}
      <div class="filters"><select data-f="campos" data-k="g" data-r="${id}"><option value="">Todas las etapas</option>${CAMPO_GRUPOS.map(([k, n]) => `<option value="${k}" ${F.g === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <select data-f="campos" data-k="sol" data-r="${id}"><option value="">Todos los campos</option><option value="1" ${F.sol ? 'selected' : ''}>Solo candidatos a simplificar</option></select></div>
      ${region(id, build)}`;
  }
  function camposExcel() {
    const wb = XLSX.utils.book_new(), d = usoCampos().map(x => ({ Etapa: x.grupo, Campo: x.campo, 'Código interno': x.k, 'En la ficha': x.visible ? 'Visible' : 'Más datos', 'Clientes en la etapa': x.base, 'Clientes con el dato': x.llenos, '% lleno': x.pct == null ? '' : x.pct, 'Ediciones (30 días)': x.ed, 'Última edición': x.ult ? fdate(iso(new Date(x.ult))) : 'nunca', 'Qué hacer': x.sug === '—' ? '' : x.sug }));
    const ws = XLSX.utils.json_to_sheet(d.length ? d : [{ 'Sin datos': '' }]); ws['!cols'] = [14, 44, 22, 12, 12, 12, 9, 12, 14, 44].map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, 'Uso de campos'); XLSX.writeFile(wb, `Uso_de_campos_${iso(today())}.xlsx`); toast('Excel generado');
  }
  /* ---- Cobranza: a quién cobrar (créditos por desembolsar, ordenados por urgencia) ---- */
  const COB_GRUPOS = [['atras', 'Atrasados: ya debieron desembolsar', 'rojo'], ['sem', 'Esta semana (0 a 7 días)', 'amar'], ['mes', 'Este mes (8 a 30 días)', 'verde'], ['desp', 'Más adelante (más de 30 días)', 'gris'], ['sin', 'Sin fecha de desembolso', 'gris'], ['ini', 'Solo falta la cuota inicial', 'gris']];
  const diasSin = (ts) => ts ? Math.floor((Date.now() - ts) / 864e5) : null;
  function cobrarDatos() {
    const F = flt('cobrar', { q: '', ejec: '', banco: '', proy: '', vend: '', sin: '' }), tip = diasTipicos(), ult = new Map(), prox = new Map();
    S.seguimientos.forEach(x => { if (!ult.get(x.opId) || x.ts > ult.get(x.opId)) ult.set(x.opId, x.ts); if (x.fCompromiso && !x.resuelto) { const c = prox.get(x.opId); if (!c || x.fCompromiso < c.f) prox.set(x.opId, { f: x.fCompromiso, t: x.proxima || x.nota }); } });
    const todos = rows().filter(r => r.d.etapa !== 'cerrado' && r.o.evEstadoOC !== 'Devuelto').map(r => {
      const esp = desembolsoEsperado(r.o, tip, r.d), pc = porCobrar({ o: r.o, esp }), n = esp.fecha ? diff(pd(esp.fecha), today()) : null, u = ult.get(r.o.id) || 0, dsc = diasSin(u);
      const g = pc.rec ? 'ini' : n == null ? 'sin' : (esp.orig || n < 0) ? 'atras' : n <= 7 ? 'sem' : n <= 30 ? 'mes' : 'desp';
      return { ...r, esp, pc, n, g, u, dsc, prox: prox.get(r.o.id) };
    }).filter(x => x.pc.total > 0);
    const list = todos.filter(x => match(x, F.q) && (!F.ejec || x.o.ejecBanco === F.ejec) && (!F.banco || x.o.banco === F.banco) && (!F.proy || x.o.proyecto === F.proy) && (!F.vend || x.o.vendedor === F.vend) && (!F.sin || x.dsc == null || x.dsc >= 7))
      .sort((a, b) => (a.esp.fecha || '9999').localeCompare(b.esp.fecha || '9999') || b.pc.total - a.pc.total);
    return { F, todos, list };
  }
  function vCobrar() {
    const id = 'rg-cob', F0 = flt('cobrar', { q: '', ejec: '', banco: '', proy: '', vend: '', sin: '' });
    const build = () => {
      const { list, todos } = cobrarDatos(), suma = (L) => L.reduce((t, x) => t + x.pc.total, 0), en = (...g) => list.filter(x => g.includes(x.g)), sinC = list.filter(x => x.dsc == null || x.dsc >= 7).length;
      const contacto = (x) => `<span class="cob-ult ${x.dsc == null || x.dsc >= 7 ? 'alerta' : ''}">${x.dsc == null ? 'Sin contacto' : x.dsc === 0 ? 'Hoy' : x.dsc === 1 ? 'hace 1 día' : 'hace ' + x.dsc + ' días'}</span>`;
      const fila = (x) => `<div class="cob-row"><div class="cob-c"><a href="#/cliente/${x.o.id}" title="${esc(x.d.siguiente || '')}"><b>${esc(x.o.cliente)}</b></a><div class="small muted">${esc(x.o.proyecto || '')} ${esc(x.o.unidad || '')} · ${esc(x.o.banco || 'sin banco')}${x.o.ejecBanco ? ' · ' + esc(x.o.ejecBanco) : ''}</div>${x.prox ? `<div class="small cob-p">Compromiso ${fdate(x.prox.f).slice(0, 5)}: ${esc(x.prox.t || '')}</div>` : ''}</div>
        <div class="cob-m"><b title="Financiamiento ${money(x.pc.fin)} · bono ${money(x.pc.bono)} · bono verde ${money(x.pc.verde)} · inicial pendiente ${money(x.pc.ini)}">${money(x.pc.total)}</b></div>
        <div class="cob-d">${x.esp.fecha ? `<b>${fdate(x.esp.fecha).slice(0, 5)}</b>${x.esp.tipo === 'Programado' ? '' : ' <span class="small muted">(est.)</span>'}<div class="small muted">${x.n === 0 ? 'hoy' : x.n > 0 ? 'en ' + x.n + ' días' : 'hace ' + (-x.n) + ' días'}</div>` : '<span class="muted small">sin fecha</span>'}</div>
        <div class="cob-k">${contacto(x)}</div>
        <div class="cob-a"><button class="btn sm" data-act="quickseg" data-op="${x.o.id}" data-t="Llamada" title="Anotar una llamada">Llamé</button><button class="btn sm" data-act="quickseg" data-op="${x.o.id}" data-t="WhatsApp" title="Anotar un WhatsApp">WhatsApp</button></div></div>`;
      if (!todos.length) return '<div class="card"><div class="empty">No hay créditos por cobrar. Para que aparezcan, llena el monto a financiar, el bono o la cuota inicial pendiente de cada cliente.</div></div>';
      return `<div class="card cob-sum"><span><b>${money(suma(list))}</b><small>por cobrar</small></span><span class="${en('atras', 'sem').length ? 'txt-rojo' : ''}"><b>${money(suma(en('atras', 'sem')))}</b><small>atrasado + esta semana</small></span><span class="${sinC ? 'txt-amar' : ''}"><b>${sinC}</b><small>sin contacto hace 7+ días</small></span></div>
        ${COB_GRUPOS.map(([k, t, c]) => { const L = en(k); return L.length ? `<details class="cob-g" ${k === 'atras' || k === 'sem' ? 'open' : ''}><summary><b>${t}</b> <span class="muted small">· ${L.length} ${L.length === 1 ? 'crédito' : 'créditos'} · ${money(suma(L))}</span></summary><div class="card cob-list">${L.map(fila).join('')}</div></details>` : ''; }).join('') || '<div class="card"><div class="empty">Ningún crédito coincide con los filtros.</div></div>'}`;
    };
    const sel = (k, label, opts) => `<select data-f="cobrar" data-k="${k}" data-r="${id}"><option value="">${label}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(F0[k]) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `${pageHead('A quién cobrar', 'Créditos por desembolsar, del más urgente al menos urgente.', `<button class="btn" data-act="cobrar-excel">Descargar Excel</button>`,
      '<b>Por cobrar</b> = saldo a financiar + bonos (MiVivienda y verde, hasta que el banco desembolse) + cuota inicial pendiente. La fecha dice <b>(est.)</b> cuando la calcula el CRM: confírmala con el banco. En rojo se marca al cliente que lleva 7 días o más sin contacto. Toca "Llamé" o "WhatsApp" para anotar una gestión. Pasa el mouse sobre el nombre para ver qué le falta.')}
      <div class="filters"><input type="search" placeholder="Buscar cliente o DNI…" value="${esc(F0.q)}" data-f="cobrar" data-k="q" data-r="${id}">${sel('ejec', 'Todos los ejecutivos de banco', uniq(o => o.ejecBanco).map(p => [p, p]))}${sel('sin', 'Todos', [['1', 'Solo sin contacto hace 7+ días']])}</div>
      <details class="fe-mas" style="margin-bottom:10px"><summary>Más filtros <span class="muted small">· banco, proyecto, vendedor</span></summary><div class="filters" style="margin-top:8px">${sel('banco', 'Todos los bancos', uniq(o => o.banco).map(p => [p, p]))}${sel('proy', 'Todos los proyectos', uniq(o => o.proyecto).map(p => [p, p]))}${sel('vend', 'Todos los vendedores', uniq(o => o.vendedor).map(p => [p, p]))}</div></details>
      ${region(id, build)}`;
  }
  function cobrarExcel() {
    const { list } = cobrarDatos(), G = Object.fromEntries(COB_GRUPOS.map(([k, t]) => [k, t]));
    const d = list.map(x => ({ Grupo: G[x.g], Cliente: x.o.cliente, DNI: x.o.dni || '', Proyecto: x.o.proyecto || '', Unidad: x.o.unidad || '', Banco: x.o.banco || '', 'Ejecutivo de banco': x.o.ejecBanco || '', Vendedor: x.o.vendedor || '', 'Saldo a financiar pendiente': x.pc.fin, 'Bono pendiente': x.pc.bono, 'Bono verde pendiente': x.pc.verde, 'Cuota inicial pendiente': x.pc.ini, 'Total por cobrar': x.pc.total,
      'Desembolso esperado': x.esp.fecha ? xlDate(x.esp.fecha) : '', 'Tipo de fecha': x.esp.tipo, 'Días para el desembolso': x.n ?? '', 'Qué falta': x.d.siguiente || '', Responsable: x.d.responsable || '', 'Último contacto': x.u ? xlDate(iso(new Date(x.u))) : 'Nunca', 'Días sin contacto': x.dsc ?? '', 'Próximo compromiso': x.prox ? xlDate(x.prox.f) : '', 'Detalle del compromiso': x.prox ? x.prox.t || '' : '' }));
    const ws = XLSX.utils.json_to_sheet(d.length ? d : [{ 'Sin datos': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' });
    ws['!cols'] = [30, 34, 12, 16, 10, 12, 22, 20, 16, 14, 14, 16, 16, 14, 18, 12, 40, 18, 14, 12, 14, 30].map(w => ({ wch: w }));
    const ref = XLSX.utils.decode_range(ws['!ref']); for (let r = 1; r <= ref.e.r; r++) [8, 9, 10, 11, 12].forEach(c => { const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (cell && cell.t === 'n') cell.z = '#,##0.00'; });
    ws['!autofilter'] = { ref: ws['!ref'] };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'A quién cobrar'); XLSX.writeFile(wb, `A_quien_cobrar_${iso(today())}.xlsx`, { cellDates: true }); toast(`Excel con ${list.length} créditos`);
  }
  /* ---- Carga masiva desde Excel (formato de cobranza): cruza por DNI, muestra qué cambiaría y recién ahí guarda ---- */
  const CARGA_COLS = [
    ['unidad', ['DEPARTAMENTO', 'UNIDAD', 'DPTO', 'N DEPARTAMENTO'], 'id'], ['cliente', ['CLIENTE', 'NOMBRE'], 'id'], ['dni', ['DNI', 'DOCUMENTO', 'DNI CE'], 'id'], ['proyecto', ['PROYECTO'], 'id'],
    ['montoBanco', ['SALDO A FINANCIAR', 'MONTO A FINANCIAR', 'FINANCIAMIENTO'], 'n'], ['bono', ['BONOS MIVIENDA', 'BONO MIVIENDA', 'BONOS', 'BONO'], 'n'], ['cob_porRecibir', ['CUOTA INICIAL PENDIENTE', 'INICIAL PENDIENTE'], 'n'],
    ['vendedor', ['VENDEDOR', 'EJECUTIVO DE VENTAS'], 't'], ['jefeVentas', ['JEFE DE VENTAS'], 't'], ['banco', ['BANCO'], 't'], ['ejecBanco', ['EJECUTIVO DE BANCO', 'EJECUTIVO BANCO', 'ASESOR DE BANCO'], 't'],
    ['observaciones', ['COMENTARIO', 'COMENTARIOS', 'OBSERVACIONES'], 't'], ['con_abogado', ['ABOGADO', 'ABOGADO A CARGO'], 't'], ['con_kardexMonto', ['KARDEX', 'N KARDEX'], 'n'],
    ['con_fFirmaCliente', ['FECHA DE FIRMA DEL CLIENTE', 'FECHA FIRMA CLIENTE'], 'd'], ['con_fFirmaRL', ['FECHA DE FIRMA INMOBILIARIA', 'FECHA FIRMA INMOBILIARIA'], 'd']];
  const hn = (x) => String(x ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const cNum = (v) => { if (v === '' || v == null) return {}; if (typeof v === 'number') return v < 0 || !isFinite(v) ? { err: 'es negativo' } : { v }; const t = String(v).replace(/S\/\.?|\s/gi, '').replace(/,(?=\d{3}(\D|$))/g, ''); const n = Number(t.replace(',', '.')); return t !== '' && isFinite(n) && n >= 0 ? { v: n } : { err: 'no es un número' }; };
  function cFecha(v) {
    if (v === '' || v == null) return {}; let y, m, d;
    if (v instanceof Date) { const x = new Date(v.getTime() + 12 * 36e5); y = x.getFullYear(); m = x.getMonth() + 1; d = x.getDate(); }
    else if (typeof v === 'number') { const p = XLSX.SSF.parse_date_code(v); if (!p) return { err: 'no es una fecha' }; y = p.y; m = p.m; d = p.d; }
    else { const t = String(v).trim(), a = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/.exec(t), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(t); if (a) { d = +a[1]; m = +a[2]; y = +a[3]; if (y < 100) y += 2000; } else if (b) { y = +b[1]; m = +b[2]; d = +b[3]; } else return { err: 'no es una fecha' }; }
    const real = new Date(y, m - 1, d); return y >= 1990 && y <= 2100 && real.getFullYear() === y && real.getMonth() === m - 1 && real.getDate() === d ? { v: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` } : { err: 'es una fecha no válida' };
  }
  function cargaLeer(buf) {
    const wb = XLSX.read(buf, { type: 'array', cellDates: true }), M = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    const hi = M.findIndex((r, i) => i < 30 && r.some(c => hn(c) === 'CLIENTE') && r.some(c => /^DNI/.test(hn(c))));
    if (hi < 0) throw new Error('no encontré la fila de encabezados (con CLIENTE y DNI)');
    const col = {}; M[hi].forEach((c, i) => { const h = hn(c); CARGA_COLS.forEach(([k, al]) => { if (!(k in col) && al.includes(h)) col[k] = i; }); });
    const filas = [];
    M.slice(hi + 1).forEach((r, i) => {
      if (!Object.values(col).some(ci => r[ci] !== '' && r[ci] != null)) return;
      const f = { n: hi + 2 + i, v: {}, err: [] };
      CARGA_COLS.forEach(([k, , tipo]) => { if (!(k in col)) return; const raw = r[col[k]]; if (raw === '' || raw == null) return;
        const x = tipo === 'n' ? cNum(raw) : tipo === 'd' ? cFecha(raw) : { v: String(raw).trim() };
        if (x.err) f.err.push(`${CRM.FIELD_LABEL[k] || k}: "${String(raw).slice(0, 20)}" ${x.err}, se omitió`); else if (x.v !== undefined && x.v !== '') f.v[k] = x.v; });
      if (f.v.dni && /^\d+$/.test(f.v.dni) && f.v.dni.length === 7) f.v.dni = '0' + f.v.dni;
      if (/^total/i.test(f.v.cliente || '')) return;
      filas.push(f);
    });
    return { filas, cols: Object.keys(col) };
  }
  function cargaPlan(filas, modo, crear) {
    const dig = (x) => String(x || '').replace(/\D/g, ''), vistos = new Set(), out = [], NUMS = new Set(['montoBanco', 'bono', 'cob_porRecibir', 'con_kardexMonto']);
    filas.forEach(f => {
      const it = { n: f.n, nombre: f.v.cliente || f.v.dni || '(sin nombre)', tipo: '', op: null, cambios: [], avisos: [...f.err] };
      if (!f.v.cliente && !f.v.dni) { it.tipo = 'prob'; it.avisos.push('Sin nombre ni DNI: se omitió la fila'); return out.push(it); }
      const dni = dig(f.v.dni), uni = hn(f.v.unidad), clave = (dni || hn(f.v.cliente)) + '|' + uni;
      if (vistos.has(clave)) { it.tipo = 'prob'; it.avisos.push('Está repetido en el Excel (mismo cliente y unidad): se omitió'); return out.push(it); }
      vistos.add(clave);
      let cand = dni ? S.ops.filter(o => dig(o.dni) === dni) : S.ops.filter(o => hn(o.cliente) === hn(f.v.cliente));
      if (cand.length > 1 && uni) { const c2 = cand.filter(o => hn(o.unidad) === uni); if (c2.length) cand = c2; }
      if (cand.length === 1 && uni && cand[0].unidad && hn(cand[0].unidad) !== uni) { it.avisos.push(`Mismo cliente pero otra unidad (${cand[0].unidad} → ${f.v.unidad}): se toma como un caso nuevo`); cand = []; }
      if (cand.length > 1) { it.tipo = 'prob'; it.avisos.push(`Hay ${cand.length} clientes con ese DNI y no sé cuál es: agrega la unidad (DEPARTAMENTO). Se omitió`); return out.push(it); }
      if (cand.length === 1) {
        const o = cand[0]; it.op = o; it.tipo = 'act';
        Object.entries(f.v).forEach(([k, v]) => {
          const id = ['cliente', 'dni', 'unidad', 'proyecto'].includes(k), ant = o[k], vacio = ant === undefined || ant === null || ant === '';
          if (id ? !vacio : (modo === 'vacios' ? !vacio : (NUMS.has(k) ? Number(ant) === v : hn(ant) === hn(v)))) return;
          it.cambios.push({ k, antes: ant, despues: v }); });
        if (!it.cambios.length) it.tipo = 'igual';
      } else if (!f.v.cliente) { it.tipo = 'prob'; it.avisos.push('No existe en el CRM y falta el nombre para crearlo: se omitió'); }
      else if (!crear) { it.tipo = 'omit'; it.avisos.push('No existe en el CRM (no se crea porque lo desmarcaste)'); }
      else { it.tipo = 'nuevo'; it.cambios = Object.entries(f.v).map(([k, v]) => ({ k, antes: '', despues: v })); }
      out.push(it);
    });
    return out;
  }
  function cargaAplicar(plan) {
    let nAct = 0, nNue = 0, max = Math.max(0, ...S.ops.map(o => +String(o.id).replace(/\D/g, '') || 0));
    plan.forEach(it => {
      if (it.tipo === 'act') { const o = it.op; it.cambios.forEach(c => { const antes = o[c.k]; o[c.k] = c.despues; (pendingOps[o.id] = pendingOps[o.id] || {})[c.k] = c.despues;
          S.log.push({ ts: Date.now(), usuario: S.actor, opId: o.id, etapa: c.k.includes('_') ? c.k.split('_')[0] : 'gen', campo: c.k, antes: antes ?? '', despues: c.despues }); }); nAct++; }
      if (it.tipo === 'nuevo') { const v = {}; it.cambios.forEach(c => { v[c.k] = c.despues; }); max++; const op = { id: 'OP-' + String(max).padStart(4, '0') + sufOff(), fechaInicio: iso(today()), ...v };
        marcaIngreso(op); S.ops.push(CRM.normalize(op)); S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'gen', campo: 'cliente', antes: '', despues: op.cliente }); nNue++; }
    });
    if (S.log.length > 6000) S.log.splice(0, S.log.length - 6000);
    S.log.push({ ts: Date.now(), usuario: S.actor, opId: '—', etapa: 'gen', campo: 'carga_excel', antes: '', despues: `${nAct} clientes actualizados, ${nNue} nuevos` });
    commit(); return { nAct, nNue };
  }
  function importarExcel() {
    if (typeof XLSX === 'undefined') return toast('No se cargó la librería de Excel.');
    const inp = $('#cargafile'); if (!inp) return toast('Recarga la página (Ctrl + F5) y vuelve a intentar');
    inp.value = '';
    inp.onchange = async () => {
      const file = inp.files[0]; inp.value = ''; if (!file) return;
      let L; try { L = cargaLeer(await file.arrayBuffer()); } catch (e) { console.error(e); return toast('No se pudo leer el Excel: ' + e.message); }
      if (!L.filas.length) return toast('El Excel no tiene filas con datos debajo de los encabezados');
      const O = { modo: 'vacios', crear: true, resp: true }, ET = { act: 'Se actualiza', nuevo: 'Cliente nuevo', prob: 'Revisar', omit: 'No se carga' };
      const pintar = () => {
        const plan = cargaPlan(L.filas, O.modo, O.crear), c = (t) => plan.filter(x => x.tipo === t).length, nCamb = plan.reduce((t, x) => t + (x.tipo === 'act' || x.tipo === 'nuevo' ? x.cambios.length : 0), 0), mostrar = plan.filter(x => x.tipo !== 'igual');
        const val = (k, v) => v === '' || v == null ? '<span class="muted">vacío</span>' : /^(montoBanco|bono|cob_porRecibir)$/.test(k) ? money(v) : /^con_fFirma/.test(k) ? fdate(v) : esc(String(v));
        return { plan, nCamb, html: `<p class="small" style="margin-top:0">Se leyeron <b>${L.filas.length}</b> filas de <b>${esc(file.name)}</b>: <b>${c('act')}</b> clientes se actualizan, <b>${c('nuevo')}</b> son nuevos, <b>${c('igual')}</b> ya están igual y <b>${c('prob') + c('omit')}</b> no se cargan. Aún no se guardó nada.</p>
          <div class="carga-op"><b class="small">¿Qué hacer con los datos que ya existen en el CRM?</b>
            <label class="small"><input type="radio" name="c-modo" value="vacios" ${O.modo === 'vacios' ? 'checked' : ''}> <b>Solo completar lo que está vacío</b> (recomendado: no pisa nada)</label>
            <label class="small"><input type="radio" name="c-modo" value="todo" ${O.modo === 'todo' ? 'checked' : ''}> Actualizar también los que son distintos (el Excel manda)</label>
            <label class="small"><input type="checkbox" id="c-crear" ${O.crear ? 'checked' : ''}> Crear los clientes que no existen en el CRM</label>
            <label class="small"><input type="checkbox" id="c-resp" ${O.resp ? 'checked' : ''}> Descargar un respaldo antes de aplicar (por si necesitas volver atrás)</label></div>
          ${mostrar.length ? `<div class="ev-tw"><table class="ev-t"><thead><tr><th>Fila</th><th>Cliente</th><th>Qué pasa</th><th>Cambios</th></tr></thead><tbody>${mostrar.slice(0, 80).map(x => `<tr><td>${x.n}</td><td>${esc(x.nombre)}${x.op ? `<div class="small muted">${x.op.id}</div>` : ''}</td><td>${ET[x.tipo]}</td><td class="small">${x.cambios.map(ch => `${esc(CRM.FIELD_LABEL[ch.k] || ch.k)}: ${ch.antes === '' || ch.antes == null ? '' : val(ch.k, ch.antes) + ' → '}<b>${val(ch.k, ch.despues)}</b>`).join('<br>')}${x.avisos.map(a => `<div class="carga-av">${esc(a)}</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>${mostrar.length > 80 ? `<p class="small muted">Se muestran 80 de ${mostrar.length}; todos se cargan al aplicar.</p>` : ''}` : '<div class="empty">No hay cambios para aplicar con estas opciones.</div>'}` };
      };
      let ult = null;
      modal({ title: 'Cargar clientes desde Excel', ok: 'Aplicar cambios', wide: true, body: '<div id="carga-box"></div>',
        onOk: (dlg) => {
          if (!ult || !ult.nCamb) { toast('No hay cambios para aplicar'); return false; }
          if (O.resp) { try { const R = respaldoArmar(); download(`Respaldo_antes_de_carga_${R.f}.json`, R.json, 'application/json'); } catch (e) { console.error(e); } }
          const r = cargaAplicar(ult.plan); toast(`✓ Carga lista: ${r.nAct} clientes actualizados y ${r.nNue} nuevos`); render(true); } });
      const dlg = $('#dlg'), box = dlg.querySelector('#carga-box');
      const draw = () => { ult = pintar(); box.innerHTML = ult.html; const ok = dlg.querySelector('[data-m=ok]'); if (ok) ok.textContent = ult.nCamb ? `Aplicar ${ult.nCamb} cambios` : 'Aplicar cambios'; };
      box.onchange = (e) => { if (e.target.name === 'c-modo') O.modo = e.target.value; if (e.target.id === 'c-crear') O.crear = e.target.checked; if (e.target.id === 'c-resp') { O.resp = e.target.checked; return; } draw(); };
      draw();
    };
    inp.click();
  }
  /* ---- Actualización semanal desde Evolta (Reporte de Venta). Evolta manda en los montos; el avance del CRM no se toca ---- */
  function parseCsv(t) {
    const rows = []; let r = [], f = '', q = false;
    for (let i = 0; i < t.length; i++) { const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true; else if (c === ',') { r.push(f); f = ''; } else if (c === '\n') { r.push(f); rows.push(r); r = []; f = ''; } else if (c !== '\r') f += c; }
    if (f !== '' || r.length) { r.push(f); rows.push(r); } return rows;
  }
  const BANCO_EV = [[/cr[eé]dito del per/i, 'BCP'], [/interbank/i, 'INTERBANK'], [/bbva/i, 'BBVA'], [/pichincha/i, 'PICHINCHA'], [/banbif|interamericano/i, 'BANBIF'], [/scotia/i, 'SCOTIABANK'], [/gnb/i, 'GNB']];
  const bancoEv = (x) => { const e = String(x || '').trim(); const m = BANCO_EV.find(([re]) => re.test(e)); return m ? m[1] : e; };
  function evoltaLeer(textos) {
    const por = new Map(), depositos = []; let leidas = 0, dolares = 0;
    textos.forEach(({ nombre, texto }) => {
      const M = parseCsv(texto); const H = (M[0] || []).map(x => String(x).trim()), ix = (k) => H.indexOf(k);
      if (ix('Tipo_Cuota') >= 0 && ix('Monto_Pagado_Real') >= 0) { // reporte "Ingreso por depósito": un renglón por pago
        const cl = (x) => String(x ?? '').trim().replace(/^=/, '').replace(/^"|"$/g, '').trim(), g = (k, r) => ix(k) < 0 ? '' : cl(r[ix(k)]);
        M.slice(1).forEach(r => { if (!r.length) return; const monto = Number(g('Monto_Pagado_Real', r)); if (!(monto > 0)) return;
          const fp = /^(\d{4})\/(\d{2})\/(\d{2})/.exec(g('Fecha_Pago', r)), tc = g('Tipo_Cuota', r), ent = g('Entidad_Financiera_SF', r);
          const tipo = tc === 'CUOTA INICIAL' ? 'Cuota inicial' : tc === 'SEPARACION' ? 'Separación' : tc === 'SALDO FINANCIAR' ? (/inmobiliaria/i.test(ent) ? 'Cuota de crédito directo' : 'Desembolso del banco') : tc === 'BONO MIVIVIENDA' ? 'Bono MiVivienda' : tc === 'BONO VERDE' ? 'Bono verde' : tc === 'BONO INTEGRADOR' ? 'Bono integrador' : tc.charAt(0) + tc.slice(1).toLowerCase();
          const d = { doc: g('Nro_Documento_Identidad', r), cliente: g('Nombres_Titular', r), proyecto: g('Proyecto', r), unidad: g('NroInmueble_1', r), tipo, monto: Math.round(monto), fp: fp ? `${fp[1]}-${fp[2]}-${fp[3]}` : '', medio: g('Medio_Pago', r), nop: g('Nro_Operacion', r), ver: g('Verificado', r) };
          d.k = hash53([d.doc, d.unidad, tc, g('Nro_Cuota', r), d.fp, d.nop, d.monto].join('|')); depositos.push(d); });
        return;
      }
      if (ix('Tipo_Cuota') >= 0 && ix('SaldoPorPagarCuota') >= 0) throw new Error(`"${nombre}" es el Reporte de Cobranza, que el CRM no usa. Sube el Reporte de Venta (Evolta: Reportes Comerciales → Reporte ventas) y el Reporte Ingreso por Depósito (Reportes Financieros).`);
      ['IdProforma', 'NroDocumentoTitular', 'MontoFinanciamiento_OC', 'EstadoOC'].forEach(k => { if (ix(k) < 0) throw new Error(`"${nombre}" no parece el Reporte de Venta de Evolta (falta la columna ${k})`); });
      M.slice(1).forEach(r => { if (!r.length || !String(r[ix('IdProforma')] || '').trim()) return; leidas++;
        const g = (k) => ix(k) < 0 ? '' : String(r[ix(k)] ?? '').trim(), n = (k) => { const t = g(k).replace(/,/g, ''); return t === '' || isNaN(Number(t)) ? null : Number(t); };
        const unidades = [1, 2, 3, 4, 5].map(i => g('NroInmueble_' + i)).filter(Boolean), fv = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(g('FechaVenta'));
        const ci = n('MontoCuotaInicial_OC'), pci = n('MontoPagadoCI_OC');
        if (/d[oó]lar/i.test(g('Moneda_OC'))) dolares++;
        por.set(g('IdProforma'), { id: g('IdProforma'), estado: g('Estado'), estadoOC: g('EstadoOC'), doc: g('NroDocumentoTitular'), cliente: g('NombresTitular'), email: g('CorreoElectronico'), tel: g('TelefonoCelular'), proyecto: g('Proyecto'), unidades,
          precio: n('PrecioVenta_OC'), fin: n('MontoFinanciamiento_OC'), desemb: n('MontoDesembolsado_OC'), bono: n('MontoBono_OC'), bonoPag: n('MontoPagadoBono_OC'), bonoVerde: n('BonoVerde_OC'), ini: ci == null ? null : Math.max(0, ci - (pci || 0)),
          estadoSF: g('EstadoSF'), tipoFin: g('TipoFinanciamiento'), entidad: g('EntidadFinanciamiento'), vendedor: g('Vendedor'), fechaVenta: fv ? `${fv[3]}-${fv[2]}-${fv[1]}` : '', dolar: /d[oó]lar/i.test(g('Moneda_OC')) }); });
    });
    return { ventas: [...por.values()], depositos, leidas, dolares };
  }
  // nombre del proyecto en Evolta -> nombre en el CRM (ej.: Evolta "ALBORADA" = CRM "ALBORADA I"); lo elegido se recuerda en Configurar
  const proyCrmDe = (n, alias) => { const k = hn(n); if (alias && alias[k]) return alias[k]; return uniq(o => o.proyecto).find(p => hn(p) === k) || n; };
  function evoltaPlan(ventas, modo, crear, alias) {
    const dig = (x) => String(x || '').replace(/\D/g, ''), U = (x) => hn(x), res = { act: [], nuevos: [], sinCrear: 0, noCrm: 0, alertas: [], igual: 0, ignoradas: 0 };
    const porId = new Map(S.ops.filter(o => o.idProforma).map(o => [String(o.idProforma), o]));
    const usados = new Set();
    ventas.forEach(v => {
      if (v.estado === 'Disponible' || !v.doc) { res.ignoradas++; return; }
      let o = porId.get(v.id), aviso = '';
      if (!o) { const cand = S.ops.filter(x => !usados.has(x.id) && (dig(x.dni) && dig(x.dni) === dig(v.doc) || (x.dni && String(x.dni).toUpperCase() === v.doc.toUpperCase())));
        let c2 = cand.filter(x => x.unidad && v.unidades.some(u => U(u) === U(x.unidad)));
        if (c2.length > 1) { const pv = U(proyCrmDe(v.proyecto, alias)), c3 = c2.filter(x => U(x.proyecto) === pv); if (c3.length) c2 = c3; } // misma unidad en dos proyectos: se decide por el proyecto
        if (c2.length === 1) o = c2[0]; else if (c2.length === 0 && cand.length === 1) { o = cand[0]; aviso = `Se cruzó por DNI pero la unidad es distinta (CRM ${o.unidad || '—'} / Evolta ${v.unidades.join(', ') || '—'}): revisa que sea el mismo caso`; } else if (cand.length > 1 && c2.length !== 1) { res.alertas.push({ t: 'dni', nombre: v.cliente, txt: `Hay ${cand.length} clientes del CRM con ese DNI y no se pudo elegir uno: no se actualizó` }); return; } }
      if (!o) { res.noCrm++;
        const pend = Math.max(0, (v.fin || 0) - (v.desemb || 0)) + Math.max(0, (v.bono || 0) - (v.bonoPag || 0)) + (v.ini || 0);
        // en seguimiento de cobranza = venta activa con minuta, con banco (no crédito directo de la inmobiliaria), en soles y con algo por cobrar
        const elegible = v.estadoOC === 'Activo' && /minuta|pagando/i.test(v.estado) && v.entidad && !/inmobiliaria/i.test(v.entidad) && !v.dolar && pend > 1;
        if (elegible && crear) res.nuevos.push(v); else if (elegible) res.sinCrear++; return; }
      usados.add(o.id);
      const cambios = [], put = (k, val, soloVacio) => { if (val == null || val === '') return; const ant = o[k], vacio = ant == null || ant === ''; if (soloVacio || modo === 'vacios') { if (!vacio) return; } if (typeof val === 'number' ? Number(ant) === val : String(ant) === String(val)) return; cambios.push({ k, antes: ant, despues: val }); };
      if (v.dolar) res.alertas.push({ t: 'dolar', o, nombre: o.cliente, txt: 'La venta está en dólares en Evolta: los montos no se cargaron' });
      else { put('precio', v.precio); put('montoBanco', v.fin); put('bono', v.bono); put('bonoVerde', v.bonoVerde); put('evDesembolsado', v.desemb); put('evBonoPagado', v.bonoPag); put('evIniPendiente', v.ini); }
      put('idProforma', v.id, true); put('evEstadoOC', v.estadoOC); put('evEstadoSF', v.estadoSF); put('evEntidad', v.entidad); put('evTipoFin', v.tipoFin); put('evSync', iso(today()));
      put('telefono', v.tel, true); put('email', v.email, true); put('vendedor', v.vendedor, true); put('banco', bancoEv(v.entidad), true);
      put('cliente', v.cliente, true); put('proyecto', proyCrmDe(v.proyecto, alias), true); put('unidad', v.unidades[0], true);
      const sig = cambios.filter(c => !['evSync'].includes(c.k));
      if (aviso) res.alertas.push({ t: 'unidad', o, nombre: o.cliente, txt: aviso });
      if (v.estadoOC === 'Devuelto') res.alertas.push({ t: 'dev', o, nombre: o.cliente, txt: 'Evolta marca esta venta como DEVUELTA: ya no saldrá en "A quién cobrar"' });
      if (v.estadoSF === 'DESEMBOLSADO' && !o.fin_fDesembolso) res.alertas.push({ t: 'desemb', o, nombre: o.cliente, txt: 'Evolta ya muestra el desembolso, pero en el CRM falta la fecha de desembolso: regístrala en Finanzas' });
      if (v.ini != null && o.cob_porRecibir != null && Math.round(Number(o.cob_porRecibir)) !== Math.round(v.ini) && !v.dolar) res.alertas.push({ t: 'ini', o, nombre: o.cliente, txt: `CRM ${money(o.cob_porRecibir)} / Evolta ${money(v.ini)}` });
      if (sig.length) res.act.push({ o, v, cambios }); else if (cambios.length) { res.act.push({ o, v, cambios, soloFecha: true }); res.igual++; } else res.igual++;
    });
    return res;
  }
  function carteraPorAsistente() {
    const tip = diasTipicos(), m = new Map();
    rows().filter(r => r.d.etapa !== 'cerrado' && r.o.evEstadoOC !== 'Devuelto').forEach(r => { const pc = porCobrar({ o: r.o, esp: desembolsoEsperado(r.o, tip, r.d) }); if (pc.total <= 0) return;
      const n = r.d.owner.cob || 'Sin asignar', a = m.get(n) || { casos: 0, total: 0 }; a.casos++; a.total += pc.total; m.set(n, a); });
    return m;
  }
  /* Los ingresos se guardan por mes en documentos aparte (meta/ing-AAAA-MM): así no engordan la configuración del CRM */
  const hash53 = (str) => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
  const mesesAtras = (n) => { const out = []; const d = new Date(today()); d.setDate(1); for (let i = 0; i < n; i++) { out.push(iso(d).slice(0, 7)); d.setMonth(d.getMonth() - 1); } return out; };
  async function ingCargar() {
    if (!CL.enabled) return S.params.evPagos || [];
    const docs = await Promise.all(mesesAtras(3).map(m => CL.getDoc('meta', 'ing-' + m).catch(() => null)));
    return docs.flatMap(d => (d && d.items) || []);
  }
  async function ingGuardar(items) {
    if (!items.length) return;
    if (!CL.enabled) { S.params.evPagos = [...(S.params.evPagos || []), ...items].slice(-3000); save(); return; }
    const id = 'ing-' + iso(today()).slice(0, 7), prev = await CL.getDoc('meta', id).catch(() => null);
    await CL.setDoc('meta', id, { items: [...((prev && prev.items) || []), ...items] });
  }
  // ingresos nuevos: diferencia entre esta carga de Evolta y la anterior, por cliente
  function evoltaPagosDe(plan) {
    const out = [];
    plan.act.forEach(({ o, cambios }) => { const d = D.get(o.id), asis = (d && d.owner.cob) || 'Sin asignar';
      const add = (tipo, monto) => { if (monto > 0) out.push({ f: iso(today()), id: o.id, cliente: o.cliente, dni: o.dni || '', proyecto: o.proyecto || '', unidad: o.unidad || '', tipo, monto: Math.round(monto), asis }); };
      cambios.forEach(c => { const antes = o[c.k];
        if (c.k === 'evIniPendiente' && antes != null && Number(antes) > Number(c.despues)) add('Cuota inicial', Number(antes) - Number(c.despues));
        if (c.k === 'evDesembolsado' && o.evSync && Number(c.despues) > Number(antes || 0)) add('Desembolso del banco', Number(c.despues) - Number(antes || 0));
        if (c.k === 'evBonoPagado' && o.evSync && Number(c.despues) > Number(antes || 0)) add('Bono MiVivienda', Number(c.despues) - Number(antes || 0)); }); });
    return out;
  }
  function depositosPlan(L, previos, alias) {
    const vistos = new Set(previos.map(x => x.k)), dig = (x) => String(x || '').replace(/\D/g, ''), primera = previos.length === 0, hoy = iso(today());
    const nuevos = [], rep = new Set();
    L.depositos.forEach(d => { if (vistos.has(d.k) || rep.has(d.k)) return; rep.add(d.k);
      const cand = S.ops.filter(o => dig(o.dni) && dig(o.dni) === dig(d.doc)); let c2 = cand.filter(o => o.unidad && hn(o.unidad) === hn(d.unidad)); if (c2.length > 1) { const c3 = c2.filter(o => hn(o.proyecto) === hn(proyCrmDe(d.proyecto, alias))); if (c3.length) c2 = c3; } const o = c2[0] || (cand.length === 1 ? cand[0] : null), dd = o && D.get(o.id);
      nuevos.push({ f: hoy, fp: d.fp, id: o ? o.id : '', cliente: o ? o.cliente : d.cliente.slice(0, 40), dni: d.doc, proyecto: o ? o.proyecto : proyCrmDe(d.proyecto, alias), unidad: d.unidad, tipo: d.tipo, monto: d.monto, asis: (dd && dd.owner.cob) || 'Sin asignar', medio: d.medio, nop: d.nop, ver: d.ver, k: d.k, ini: primera || undefined }); });
    return { nuevos, repetidos: L.depositos.length - nuevos.length, primera };
  }
  function evoltaAplicar(plan, deps) {
    const hoy = Date.now(), asis = {}, pagos = deps && deps.length ? deps : (plan.sinDelta ? [] : evoltaPagosDe(plan)); // se calculan antes de pisar los montos anteriores
    let max = Math.max(0, ...S.ops.map(o => +String(o.id).replace(/\D/g, '') || 0)), nAct = 0, nNue = 0, totIni = 0, totDes = 0;
    pagos.forEach(p => { const a = (asis[p.asis] = asis[p.asis] || { ini: 0, des: 0 }); if (/^(Cuota inicial|Separación)$/.test(p.tipo)) { a.ini += p.monto; totIni += p.monto; } else if (/^(Desembolso|Bono)/.test(p.tipo)) { a.des += p.monto; totDes += p.monto; } });
    plan.act.forEach(({ o, cambios, soloFecha }) => { cambios.forEach(c => { const antes = o[c.k];
        o[c.k] = c.despues; (pendingOps[o.id] = pendingOps[o.id] || {})[c.k] = c.despues;
        if (c.k !== 'evSync') S.log.push({ ts: hoy, usuario: S.actor, opId: o.id, etapa: 'gen', campo: c.k, antes: antes ?? '', despues: c.despues }); }); if (!soloFecha) nAct++; });
    const nuevos = [];
    plan.nuevos.forEach(v => { max++; const op = { id: 'OP-' + String(max).padStart(4, '0') + sufOff(), fechaInicio: iso(today()), cob_fInicio: iso(today()), fechaVenta: v.fechaVenta || undefined, cliente: v.cliente, dni: v.doc, proyecto: proyCrmDe(v.proyecto, S.params.aliasProy), unidad: v.unidades[0] || undefined, vendedor: v.vendedor || undefined, banco: bancoEv(v.entidad) || undefined,
        telefono: v.tel || undefined, email: v.email || undefined, precio: v.precio ?? undefined, montoBanco: v.fin ?? undefined, bono: v.bono ?? undefined, bonoVerde: v.bonoVerde ?? undefined, evDesembolsado: v.desemb ?? undefined, evBonoPagado: v.bonoPag ?? undefined, evIniPendiente: v.ini ?? undefined,
        cob_porRecibir: v.ini ?? undefined, idProforma: v.id, evEstadoOC: v.estadoOC, evEstadoSF: v.estadoSF, evEntidad: v.entidad, evTipoFin: v.tipoFin, evSync: iso(today()) };
      Object.keys(op).forEach(k => op[k] === undefined && delete op[k]); marcaIngreso(op); S.ops.push(CRM.normalize(op)); nuevos.push(op.id); S.log.push({ ts: hoy, usuario: S.actor, opId: op.id, etapa: 'gen', campo: 'cliente', antes: '', despues: op.cliente }); nNue++; });
    recompute();
    if (nuevos.length) { const ids = new Set(nuevos); planAssign(ids).filter(p => p.stage === 'cob').forEach(p => { const o = getOp(p.op); if (o) { o[p.key] = p.who; (pendingOps[o.id] = pendingOps[o.id] || {})[p.key] = p.who; } }); }  // reparto de Cobranzas por proyecto y carga
    if (S.log.length > 6000) S.log.splice(0, S.log.length - 6000);
    recompute(); const car = carteraPorAsistente(), carteraAsis = {}; let cartera = 0; car.forEach((a, n) => { carteraAsis[n] = Math.round(a.total); cartera += a.total; });
    const hist = (S.params.evHist || []).filter(h => h.f !== iso(today())); hist.push({ f: iso(today()), por: S.actor || '', nuevos: nNue, ini: Math.round(totIni), des: Math.round(totDes), cartera: Math.round(cartera), asis: Object.fromEntries(Object.entries(asis).map(([n, a]) => [n, { ini: Math.round(a.ini), des: Math.round(a.des) }])), carteraAsis });
    S.params.evHist = hist.slice(-30);
    const cid = String(Date.now()); pagos.forEach(p => { p.c = cid; });
    ingGuardar(pagos).then(() => { ui.ingItems = undefined; }).catch(e => toast('No se pudo guardar el historial de ingresos: ' + (e.code === 'permission-denied' ? 'solo la administradora puede' : e.message)));
    S.params.ultimaEvolta = { fecha: iso(today()), por: S.actor || '', actualizados: nAct, nuevos: nNue };
    S.log.push({ ts: hoy, usuario: S.actor, opId: '—', etapa: 'gen', campo: 'sync_evolta', antes: '', despues: `${nAct} clientes actualizados, ${nNue} nuevos` });
    commit(); return { nAct, nNue };
  }
  /* Casilla guía de la actualización semanal: qué subir y qué ya se subió */
  const evDiasDesde = (f) => f ? diasEntre(pd(f), today()) : null;
  function evActCard() {
    if (!can('a_import')) return '';
    const U = S.params.evUlt || {}, paso = (n, t, d, f) => { const dd = evDiasDesde(f), ok = f && dd <= 7; return `<div class="ea-p"><span class="ea-n ${ok ? 'ok' : ''}">${ok ? '✓' : n}</span><div><b>${t}</b><div class="small muted">${d}</div>${n === 3 ? '' : `<div class="small ${ok ? '' : 'txt-amar'}">${f ? `Última carga: ${fdate(f)}${dd ? ` (hace ${dd} ${dd === 1 ? 'día hábil' : 'días hábiles'})` : ' (hoy)'}${ok ? '' : ' · toca actualizar'}` : 'Aún no se ha cargado'}</div>`}</div></div>`; };
    return `<div class="card ea-card" data-drop="evolta"><div class="card-b"><div class="rs-top"><b>Actualización semanal desde Evolta <span class="small muted">· cada lunes</span></b><button class="btn pri sm" data-act="evolta-sync">Subir los archivos de Evolta</button></div>
      <p class="small muted" style="margin:6px 0 0">Tip: también puedes <b>arrastrar los 2 archivos aquí</b> y se abre directo el resumen.</p>
      <div class="ea-g">${paso(1, 'Reporte de Venta', 'Descárgalo de Evolta en CSV. Si Evolta lo entrega en varios archivos, súbelos todos.', U.ventas)}${paso(2, 'Reporte Ingreso por Depósito', 'Descárgalo de Evolta en CSV. Sirve para detectar los pagos nuevos de la semana.', U.depositos)}${paso(3, 'Revisar y aplicar', 'Se abre solo el resumen: revísalo y toca “Aplicar”. El respaldo se descarga solo y el avance de cada cliente no se mueve.', '')}</div>
      <details class="fe" style="margin-top:6px"><summary>Cómo descargarlos de Evolta (paso a paso)</summary><div class="small" style="margin:6px 0 0">
        <b>Reporte de Venta</b><ol style="margin:4px 0 8px;padding-left:20px"><li>En Evolta, menú izquierdo: <b>Reportes Comerciales → Reporte ventas</b>.</li><li>Déjalo con <b>todos los proyectos y sin filtros</b> (si sale filtrado, el CRM recibe pocas ventas).</li><li>Descárgalo en <b>CSV</b>. Si Evolta lo entrega en varios archivos, descárgalos todos.</li></ol>
        <b>Reporte Ingreso por Depósito</b><ol style="margin:4px 0 8px;padding-left:20px"><li>En Evolta, menú izquierdo: <b>Reportes Financieros → Reporte Ingreso por Depósito</b> (pagos recibidos).</li><li>Pon <b>Fecha de inicio</b> y <b>Fecha de fin</b> (desde la última carga hasta hoy; la primera vez, desde el inicio de las ventas).</li><li>Marca <b>Csv</b> (no Excel) y toca <b>Exportar</b>.</li></ol>
        <b>No descargues</b> “Separación” ni “Cuotas vencidas”: el CRM no los usa. Luego sube los 2 archivos aquí arriba y revisa el resumen antes de tocar “Aplicar”.</div></details>
      <details class="fe" style="margin-top:6px"><summary>¿Cómo leer esto?</summary><p class="small" style="margin:6px 0 0">Cada paso se marca con ✓ cuando se cargó en los últimos 7 días hábiles. No necesitas subir “Separación” ni “Cuotas vencidas”. Si cargas solo uno de los dos reportes, el CRM actualiza solo esa parte. Los archivos se leen en tu computadora; el CRM solo guarda los montos de los clientes.</p></details></div></div>`;
  }
  document.addEventListener('dragover', (e) => { if (e.target.closest && e.target.closest('[data-drop=evolta]')) e.preventDefault(); });
  document.addEventListener('drop', (e) => { const z = e.target.closest && e.target.closest('[data-drop=evolta]'); if (!z) return; e.preventDefault();
    if (!can('a_import')) return toast(NOPERM); const f = [...(e.dataTransfer.files || [])].filter(x => /\.csv$/i.test(x.name)); if (!f.length) return toast('Arrastra los archivos CSV que bajaste de Evolta'); evoltaSync(f); });
  function evoltaSync(dropped) {
    const inp = $('#evcsv'); if (!inp) return toast('Recarga la página (Ctrl + F5) y vuelve a intentar');
    inp.value = '';
    const run = async (files) => {
      if (!files.length) return;
      let L; try { L = evoltaLeer(await Promise.all(files.map(async f => ({ nombre: f.name, texto: new TextDecoder('utf-8').decode(await f.arrayBuffer()).replace(/^﻿/, '') })))); } catch (e) { console.error(e); return toast('No se pudo leer: ' + e.message); }
      if (!L.ventas.length && !L.depositos.length) return toast('Los archivos no tienen ventas ni depósitos');
      const previos = await ingCargar().catch(() => []);
      const O = { modo: 'evolta', crear: true, resp: true, alias: { ...(S.params.aliasProy || {}) } };
      const pintar = () => {
        const R = evoltaPlan(L.ventas, O.modo, O.crear, O.alias), DP = depositosPlan(L, previos, O.alias); R.sinDelta = L.depositos.length > 0; R.deps = DP.nuevos; const sig = R.act.filter(x => !x.soloFecha), fm = (k, v) => /^(precio|montoBanco|bono|bonoVerde|evDesembolsado|evBonoPagado|evIniPendiente)$/.test(k) ? money(v) : esc(String(v ?? ''));
        const hayBase = sig.some(x => x.cambios.some(y => y.k === 'evIniPendiente' && y.antes != null)), cobrado = sig.reduce((t, x) => { const c = x.cambios.find(y => y.k === 'evIniPendiente'); return t + (c && c.antes != null && Number(c.antes) > Number(c.despues) ? Number(c.antes) - Number(c.despues) : 0); }, 0);
        const desemb = sig.reduce((t, x) => { const c = x.cambios.find(y => y.k === 'evDesembolsado'); return t + (c && Number(c.despues) > Number(c.antes || 0) ? Number(c.despues) - Number(c.antes || 0) : 0); }, 0);
        const claves = ['precio', 'montoBanco', 'bono', 'bonoVerde', 'evDesembolsado', 'evBonoPagado', 'evIniPendiente'], etq = { evDesembolsado: 'Desembolsado', evBonoPagado: 'Bono pagado', evIniPendiente: 'Inicial pendiente' };
        const filas = sig.filter(x => x.cambios.some(c => claves.includes(c.k))).slice(0, 60), nuevoFin = R.nuevos.length;
        return { R, nCamb: sig.length + R.nuevos.length + DP.nuevos.length, html: `<p class="small" style="margin-top:0">Se leyeron <b>${L.leidas}</b> filas (<b>${L.ventas.length}</b> ventas distintas). <b>${sig.length}</b> clientes del CRM se actualizan, <b>${R.igual}</b> ya estaban al día y <b>${R.nuevos.length}</b> ventas nuevas se suman al seguimiento. Aún no se guardó nada.</p>
          <details class="carga-op fe-mas"><summary><b class="small">Opciones · ya vienen elegidas las recomendadas</b></summary><span class="small">Se actualizan los <b>montos</b> (precio, financiamiento, bonos, desembolsado e inicial pendiente) y se completan datos vacíos (teléfono, correo, vendedor, banco). <b>No se toca el avance</b>: fechas, firmas, notaría, abogado, kardex, cláusulas, seguimientos ni etapas.</span>
            <label class="small"><input type="radio" name="e-modo" value="evolta" ${O.modo === 'evolta' ? 'checked' : ''}> <b>Evolta manda en los montos</b> (recomendado)</label>
            <label class="small"><input type="radio" name="e-modo" value="vacios" ${O.modo === 'vacios' ? 'checked' : ''}> Solo completar lo que está vacío</label>
            <label class="small"><input type="checkbox" id="e-crear" ${O.crear ? 'checked' : ''}> <span><b>Sumar al CRM las ventas que están en seguimiento de cobranza</b> y aún no están (${O.crear ? R.nuevos.length : R.sinCrear}): ventas activas con minuta, con banco y con algo por cobrar. Se reparten entre los asistentes de Cobranzas por proyecto.</span></label>
            <label class="small"><input type="checkbox" id="e-resp" ${O.resp ? 'checked' : ''}> Descargar un respaldo antes de aplicar</label></details>
          ${(() => { const nomEv = [...new Set([...L.ventas.map(v => v.proyecto), ...L.depositos.map(d => d.proyecto)].filter(Boolean))].sort(), crm = uniq(o => o.proyecto).sort();
            const filas = nomEv.map(n => { const k = hn(n), act = proyCrmDe(n, O.alias), existe = crm.some(p => hn(p) === hn(act)), parecidos = crm.filter(p => hn(p) !== k && hn(p).startsWith(k)).length, dudoso = !O.alias[k] && (!existe || parecidos > 0); return { n, act, existe, dudoso, nv: L.ventas.filter(v => v.proyecto === n).length + L.depositos.filter(d => d.proyecto === n).length }; });
            const dud = filas.filter(f => f.dudoso).length; if (!filas.length) return '';
            return `<details class="fe-mas" style="margin:6px 0" ${dud ? 'open' : ''}><summary><b>Nombres de proyecto</b>: Evolta → CRM ${dud ? `<span class="badge amar plain">${dud} por confirmar</span>` : '<span class="muted small">· todo confirmado</span>'}</summary><p class="small muted" style="margin:6px 0">Elige a qué proyecto del CRM corresponde cada nombre de Evolta (por ejemplo, "ALBORADA" = "ALBORADA I"). Los clientes que ya están en el CRM no cambian ni pierden su avance; se recuerda lo que elijas.</p>
              <div class="ev-tw"><table class="ev-t"><thead><tr><th>Proyecto en Evolta</th><th>Registros</th><th>Proyecto en el CRM</th></tr></thead><tbody>${filas.map(f => `<tr class="${f.dudoso ? 'falta' : ''}"><td><b>${esc(f.n)}</b></td><td>${f.nv}</td><td><select data-alias="${esc(f.n)}">${f.existe ? '' : `<option value="__nuevo" selected>(proyecto nuevo) ${esc(f.n)}</option>`}${crm.map(p => `<option value="${esc(p)}" ${hn(p) === hn(f.act) ? 'selected' : ''}>${esc(p)}</option>`).join('')}${f.existe ? `<option value="__nuevo">(proyecto nuevo) ${esc(f.n)}</option>` : ''}</select></td></tr>`).join('')}</tbody></table></div></details>`; })()}
          <div class="cob-sum card"><span><b>${hayBase ? money(cobrado) : '—'}</b><small>${hayBase ? 'de inicial cobrada desde la última vez' : 'primera carga: desde la próxima verás cuánto se cobró'}</small></span><span><b>${money(desemb)}</b><small>de desembolsos nuevos</small></span><span class="${R.alertas.length ? 'txt-amar' : ''}"><b>${R.alertas.length}</b><small>alertas para revisar</small></span></div>
          ${(() => { const dep = L.depositos.length > 0, P = dep ? DP.nuevos : evoltaPagosDe(R); if (!P.length && !dep) return ''; const tot = P.reduce((t, x) => t + x.monto, 0);
            return `<details class="fe-mas" style="margin:4px 0"><summary><b>${P.length}</b> ingresos nuevos${dep ? ' (reporte de depósitos)' : ' detectados por diferencia'} por <b>${money(tot)}</b>${dep && DP.repetidos ? ` · ${DP.repetidos} ya estaban registrados` : ''}${DP.primera && dep ? ' · carga inicial' : ''}</summary>${P.length ? `<div class="ev-tw"><table class="ev-t"><thead><tr><th>${dep ? 'Fecha de pago' : 'Carga'}</th><th>Cliente</th><th>Tipo</th><th>Monto</th>${dep ? '<th>Medio</th><th>N° operación</th>' : ''}<th>Asistente</th></tr></thead><tbody>${P.slice(0, 30).map(x => `<tr><td>${fdate(dep ? x.fp : x.f)}</td><td>${esc(x.cliente)}</td><td>${esc(x.tipo)}</td><td>${money(x.monto)}</td>${dep ? `<td>${esc(x.medio || '')}</td><td>${esc(x.nop || '')}</td>` : ''}<td>${esc(x.asis)}</td></tr>`).join('')}</tbody></table></div>${P.length > 30 ? `<p class="small muted">Se muestran 30 de ${P.length}; todos se guardan.</p>` : ''}` : '<p class="small muted" style="margin:6px 0 0">No hay depósitos nuevos desde la última carga.</p>'}</details>`; })()}
          ${R.alertas.length ? `<h3 style="margin:10px 0 4px">Para revisar</h3>${[['dev', 'ventas que Evolta marca como DEVUELTAS (ya no salen en "A quién cobrar")'], ['desemb', 'clientes que Evolta ya muestra desembolsados, pero en el CRM falta la fecha de desembolso (regístrala en Finanzas)'], ['ini', 'clientes con cuota inicial pendiente distinta entre CRM y Evolta (no se cambia el avance de Cobranzas: confírmalo y corrígelo en la ficha)'], ['unidad', 'clientes cruzados por DNI con otra unidad (revisa que sea el mismo caso)'], ['dni', 'DNI con varios clientes en el CRM (no se actualizaron)'], ['dolar', 'ventas en dólares (los montos no se cargaron)']].map(([t, tx]) => { const L = R.alertas.filter(a => a.t === t); return L.length ? `<details class="fe-mas" style="margin:4px 0"><summary><b>${L.length}</b> ${tx}</summary><ul class="small" style="margin:6px 0 0 18px">${L.slice(0, 30).map(a => `<li>${esc(a.nombre || '')}${t === 'ini' || t === 'unidad' ? ': ' + esc(a.txt) : ''}</li>`).join('')}${L.length > 30 ? `<li class="muted">y ${L.length - 30} más</li>` : ''}</ul></details>` : ''; }).join('')}` : ''}
          ${filas.length ? `<details class="fe-mas" style="margin:4px 0"><summary><b>Ver los cambios por cliente</b> (${sig.length})</summary><div class="ev-tw"><table class="ev-t"><thead><tr><th>Cliente</th><th>Cambios en los montos</th></tr></thead><tbody>${filas.map(x => `<tr><td>${esc(x.o.cliente)}<div class="small muted">${x.o.id}</div></td><td class="small">${x.cambios.filter(c => claves.includes(c.k) && !((c.antes == null || c.antes === '') && c.despues === 0 && /^(evDesembolsado|evBonoPagado|bonoVerde)$/.test(c.k))).map(c => `${esc(etq[c.k] || CRM.FIELD_LABEL[c.k] || c.k)}: ${c.antes == null || c.antes === '' ? '' : fm(c.k, c.antes) + ' → '}<b>${fm(c.k, c.despues)}</b>`).join('<br>')}</td></tr>`).join('')}</tbody></table></div>${sig.length > 60 ? `<p class="small muted">Se muestran 60; todos se actualizan al aplicar.</p>` : ''}</details>` : '<div class="empty">No hay cambios en los montos con estas opciones.</div>'}
          ${L.dolares ? `<p class="small muted">${L.dolares} venta${L.dolares > 1 ? 's' : ''} en dólares: los montos no se cargan.</p>` : ''}` };
      };
      let ult = null;
      modal({ title: 'Actualizar desde Evolta (ventas y depósitos)', ok: 'Aplicar cambios', wide: true, body: '<div id="ev-box"></div>',
        onOk: () => { if (!ult || !ult.nCamb) { toast('No hay cambios para aplicar'); return false; }
          if (O.resp) { try { const R = respaldoArmar(); download(`Respaldo_antes_de_Evolta_${R.f}.json`, R.json, 'application/json'); } catch (e) { console.error(e); } }
          S.params.aliasProy = { ...(S.params.aliasProy || {}), ...O.alias };
          S.params.evUlt = { ...(S.params.evUlt || {}), ...(L.ventas.length ? { ventas: iso(today()) } : {}), ...(L.depositos.length ? { depositos: iso(today()) } : {}) };
          const r = evoltaAplicar(ult.R, ult.R.deps); toast(`✓ Evolta al día: ${r.nAct} clientes actualizados${r.nNue ? ' y ' + r.nNue + ' nuevos' : ''}`); render(true); } });
      const dlg = $('#dlg'), box = dlg.querySelector('#ev-box');
      const draw = () => { ult = pintar(); box.innerHTML = ult.html; const ok = dlg.querySelector('[data-m=ok]'); if (ok) ok.textContent = ult.nCamb ? `Aplicar (${ult.nCamb} cambios)` : 'Aplicar cambios'; };
      box.onchange = (e) => { if (e.target.dataset.alias !== undefined) O.alias[hn(e.target.dataset.alias)] = e.target.value === '__nuevo' ? e.target.dataset.alias : e.target.value; if (e.target.name === 'e-modo') O.modo = e.target.value; if (e.target.id === 'e-crear') O.crear = e.target.checked; if (e.target.id === 'e-resp') { O.resp = e.target.checked; return; } draw(); };
      draw();
    };
    if (dropped && dropped.length) return run(dropped);
    inp.onchange = () => { const f = [...inp.files]; inp.value = ''; run(f); };
    inp.click();
  }
  /* ---- Botón de Evolta hacia el CRM: Evolta abre #/evolta/<idProforma> y el CRM lleva a la ficha de ese cliente ---- */
  const BOTON_EVOLTA = () => "javascript:(function(){var m=/idProforma=(\\d+)/i.exec(location.href);if(!m){alert('Abre la ficha de un cliente en Evolta y vuelve a tocar este boton.');return;}window.open('" + location.origin + location.pathname + "#/evolta/'+m[1],'_blank');})();";
  function vEvoltaIr(id) {
    const o = S.ops.find(x => String(x.idProforma || '') === String(id));
    if (o) { setTimeout(() => { location.replace('#/cliente/' + o.id); }, 0); return '<div class="empty">Abriendo la ficha del cliente…</div>'; }
    // al abrir desde Evolta el CRM puede estar todavía cargando los datos: se reintenta unos segundos
    if ((ui.evTry || 0) < (S.ops.length ? 2 : 10)) { ui.evTry = (ui.evTry || 0) + 1; setTimeout(() => { if (route().view === 'evolta') render(true); }, 1200); return '<div class="empty">Buscando al cliente…</div>'; }
    ui.evTry = 0;
    return `${pageHead('Cliente de Evolta', `Proforma N° ${esc(id)}`, '', '')}<div class="card"><div class="card-b"><p><b>Este cliente todavía no está en el CRM.</b> No encontré ningún cliente con el número de proforma ${esc(id)}.</p>
      <p class="small muted">Puede pasar por dos motivos: el cliente aún no entró en la última actualización de Evolta, o está en el CRM pero sin su número de proforma (se completa al usar <b>Actualizar desde Evolta</b>).</p>
      <p>${can('a_import') ? '<a class="btn pri" href="#/operaciones">Ir a Resumen de operaciones</a> ' : ''}<a class="btn" href="#/clientes">Buscar en Clientes</a></p></div></div>`;
  }
  /* ---- Ingresos nuevos: lo que Evolta informó de más entre una carga y la siguiente ---- */
  function ingresosDatos() {
    const F = flt('ingresos', { f: '', a: '', t: '' }), todos = ui.ingItems || [], kc = (x) => x.c || x.f, fechas = [...new Set(todos.map(kc))].sort().reverse(), f0 = F.f === 'todas' ? 'todas' : (F.f || fechas[0] || '');
    const L = todos.filter(x => (f0 === 'todas' || kc(x) === f0) && (!F.a || x.asis === F.a) && (!F.t || x.tipo === F.t)).sort((a, b) => (b.fp || b.f).localeCompare(a.fp || a.f) || b.monto - a.monto);
    return { F, todos, fechas, f0, L };
  }
  const cargaTxt = (c) => { if (!c) return ''; if (/^\d{10,}$/.test(c)) { const d = new Date(+c); return `${fdate(iso(d))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; } return fdate(c); };
  function vIngresos() {
    const id = 'rg-ing', F0 = flt('ingresos', { f: '', a: '', t: '' });
    if (ui.ingItems === undefined) { ui.ingItems = null; ingCargar().then(it => { ui.ingItems = it; if (route().view === 'ingresos') render(true); }).catch(e => { ui.ingItems = []; if (route().view === 'ingresos') render(true); }); }
    if (ui.ingItems === null) return `${pageHead('Ingresos nuevos', 'Pagos informados por Evolta.', '', '')}<div class="empty">Cargando los ingresos…</div>`;
    const build = () => {
      const { L, todos, f0 } = ingresosDatos(), tot = L.reduce((t, x) => t + x.monto, 0), por = (re) => L.filter(x => re.test(x.tipo)).reduce((a, x) => a + x.monto, 0);
      if (!todos.length) return '<div class="card"><div class="empty">Aún no hay ingresos registrados.<br>Sube el reporte <b>"Ingreso por depósito"</b> de Evolta en <b>Actualizar desde Evolta</b>: cada pago queda con su fecha, medio y número de operación.</div></div>';
      const esIni = L.some(x => x.ini);
      return `<div class="card cob-sum"><span><b>${money(tot)}</b><small>${L.length} ${L.length === 1 ? 'ingreso' : 'ingresos'}${f0 === 'todas' ? ' en todas las cargas' : ' en la carga del ' + cargaTxt(f0)}${esIni && f0 !== 'todas' ? ' (carga inicial)' : ''}</small></span><span><b>${money(por(/^(Cuota inicial|Separación)$/))}</b><small>cuota inicial y separación</small></span><span><b>${money(por(/^Desembolso/))}</b><small>desembolsos del banco</small></span><span><b>${money(por(/^Bono/))}</b><small>bonos</small></span><span><b>${money(por(/crédito directo/))}</b><small>crédito directo</small></span></div>
        <div class="card"><div class="ops-tw">${tbl(id + '-t', [{ h: 'Fecha de pago', f: x => x.fp ? fdate(x.fp) : `<span class="muted">${fdate(x.f)} (carga)</span>`, s: x => x.fp || x.f }, { h: 'Cliente', f: x => { const o = x.id && getOp(x.id); return o ? opLink(o) : esc(x.cliente); }, s: x => x.cliente },
          { h: 'Tipo', f: x => esc(x.tipo), s: x => x.tipo }, { h: 'Monto', cls: 'r', f: x => `<b>${money(x.monto)}</b>`, s: x => x.monto }, { h: 'Medio de pago', f: x => esc(x.medio || '—'), s: x => x.medio || '' }, { h: 'N° operación', f: x => esc(x.nop || '—'), s: x => x.nop || '' },
          { h: 'Asistente de Cobranzas', f: x => esc(x.asis), s: x => x.asis }, { h: 'Verificado', f: x => x.ver ? esc(x.ver) : '—', s: x => x.ver || '' }], L, 'No hay ingresos con ese filtro.')}</div></div>`;
    };
    const { fechas, todos } = ingresosDatos(), sel = (k, label, opts) => `<select data-f="ingresos" data-k="${k}" data-r="${id}"><option value="">${label}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(F0[k]) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `${pageHead('Ingresos nuevos', 'Cada pago que Evolta informó, con su fecha, medio y número de operación.', `<button class="btn" data-act="ingresos-excel">Descargar Excel</button>`,
      'Se llena con el reporte <b>"Ingreso por depósito"</b> de Evolta (súbelo junto con el Reporte de Venta en <b>Actualizar desde Evolta</b>): el CRM reconoce los pagos que ya registró y muestra solo los <b>nuevos</b> de cada carga. Cada pago se atribuye al asistente de Cobranzas del cliente. Si no subes ese reporte, el CRM detecta los ingresos por diferencia entre cargas (solo el monto). <b>Verificado</b> es la marca de Evolta: si dice NO, el pago aún no lo confirma Contabilidad.')}
      <div class="filters"><select data-f="ingresos" data-k="f" data-r="${id}"><option value="">Última carga${fechas[0] ? ' (' + cargaTxt(fechas[0]) + ')' : ''}</option>${fechas.slice(1).map(x => `<option value="${x}" ${F0.f === x ? 'selected' : ''}>${cargaTxt(x)}</option>`).join('')}<option value="todas" ${F0.f === 'todas' ? 'selected' : ''}>Todas las cargas</option></select>
        ${sel('t', 'Todos los tipos', [...new Set(todos.map(x => x.tipo))].sort().map(t => [t, t]))}${sel('a', 'Todos los asistentes', [...new Set(todos.map(x => x.asis))].sort().map(n => [n, n]))}</div>
      ${region(id, build)}`;
  }
  function ingresosExcel() {
    const { L } = ingresosDatos(), d = L.map(x => ({ 'Fecha de carga': xlDate(x.f), 'Fecha de pago': x.fp ? xlDate(x.fp) : '', Cliente: x.cliente, DNI: x.dni || '', Proyecto: x.proyecto || '', Unidad: x.unidad || '', Tipo: x.tipo, 'Monto (S/)': x.monto, 'Medio de pago': x.medio || '', 'N° de operación': x.nop || '', Verificado: x.ver || '', 'Asistente de Cobranzas': x.asis }));
    const ws = XLSX.utils.json_to_sheet(d.length ? d : [{ 'Sin datos': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' }); ws['!cols'] = [14, 14, 36, 12, 16, 10, 24, 14, 22, 16, 11, 24].map(w => ({ wch: w }));
    const ref = XLSX.utils.decode_range(ws['!ref']); for (let r = 1; r <= ref.e.r; r++) { const cell = ws[XLSX.utils.encode_cell({ r, c: 7 })]; if (cell && cell.t === 'n') cell.z = '#,##0.00'; }
    ws['!autofilter'] = { ref: ws['!ref'] }; const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Ingresos nuevos'); XLSX.writeFile(wb, `Ingresos_nuevos_${iso(today())}.xlsx`, { cellDates: true }); toast(`Excel con ${L.length} ingresos`);
  }
  /* ---- Unir proyectos: pasa los clientes de un proyecto a otro (solo cambia el nombre del proyecto; el avance no se toca) ---- */
  function unirProyectos() {
    const proys = uniq(o => o.proyecto).sort(); if (proys.length < 2) return toast('Hace falta tener al menos dos proyectos');
    const O = { src: '', dst: '', resp: true };
    const calc = () => {
      if (!O.src || !O.dst || O.src === O.dst) return { ok: false, html: '<p class="small muted">Elige el proyecto repetido (origen) y el proyecto al que deben pasar sus clientes (destino).</p>' };
      const src = S.ops.filter(o => o.proyecto === O.src), dst = S.ops.filter(o => o.proyecto === O.dst), uDst = new Map(dst.filter(o => o.unidad).map(o => [hn(o.unidad), o]));
      const choques = src.filter(o => o.unidad && uDst.has(hn(o.unidad))), usuarios = S.users.filter(u => (u.proyectos || []).includes(O.src));
      const copia = [['empresas', 'empresa'], ['dirProyecto', 'dirección'], ['clProyecto', 'datos de cláusula']].filter(([k]) => (S.params[k] || {})[O.src] && !(S.params[k] || {})[O.dst]).map(x => x[1]);
      return { ok: src.length > 0, src, html: `<p><b>${src.length}</b> clientes de <b>${esc(O.src)}</b> pasarán a <b>${esc(O.dst)}</b> (que hoy tiene ${dst.length}).</p>
        <div class="carga-op"><span class="small"><b>Qué cambia:</b> solo el nombre del proyecto de esos clientes. No cambian fechas, firmas, notaría, etapas ni seguimientos.</span>
          ${usuarios.length ? `<span class="small">Quienes tenían <b>${esc(O.src)}</b> a su cargo (${usuarios.map(u => esc(u.name)).join(', ')}) pasan a tener <b>${esc(O.dst)}</b>.</span>` : ''}
          ${copia.length ? `<span class="small">Se copia a ${esc(O.dst)} lo que solo tenía ${esc(O.src)}: ${copia.join(', ')}.</span>` : ''}
          <span class="small">Desde ahora, el nombre "${esc(O.src)}" de Evolta se leerá como <b>${esc(O.dst)}</b>.</span></div>
        ${choques.length ? `<div class="ev-falta"><b>Atención:</b> ${choques.length} ${choques.length === 1 ? 'unidad ya existe' : 'unidades ya existen'} en ${esc(O.dst)}. Puede que sea el mismo cliente repetido: revísalo después.<ul class="small" style="margin:6px 0 0 18px">${choques.slice(0, 8).map(o => `<li>${esc(o.unidad)}: ${esc(o.cliente)} y ${esc(uDst.get(hn(o.unidad)).cliente)}</li>`).join('')}${choques.length > 8 ? `<li class="muted">y ${choques.length - 8} más</li>` : ''}</ul></div>` : ''}
        <details class="fe-mas"><summary>Ver los clientes que pasan (${src.length})</summary><ul class="small" style="margin:6px 0 0 18px">${src.slice(0, 40).map(o => `<li>${esc(o.cliente)} · ${esc(o.unidad || 'sin unidad')} (${o.id})</li>`).join('')}${src.length > 40 ? `<li class="muted">y ${src.length - 40} más</li>` : ''}</ul></details>
        <label class="small" style="display:flex;gap:6px;margin-top:10px"><input type="checkbox" id="pu-resp" ${O.resp ? 'checked' : ''}> <span>Descargar un respaldo antes de aplicar</span></label>` };
    };
    const opts = (sel) => `<option value=""></option>${proys.map(p => `<option ${p === sel ? 'selected' : ''}>${esc(p)}</option>`).join('')}`;
    const cuerpo = () => `<div class="f-grid"><label class="f">Proyecto repetido (origen: dejará de existir)<select id="pu-src">${opts(O.src)}</select></label><label class="f">Pasar sus clientes a (destino)<select id="pu-dst">${opts(O.dst)}</select></label></div><div id="pu-res" style="margin-top:10px"></div>`;
    let ult = null;
    modal({ title: 'Unir proyectos', ok: 'Unir proyectos', wide: true, body: cuerpo(),
      onOk: () => {
        if (!ult || !ult.ok) { toast('Elige origen y destino distintos'); return false; }
        if (O.resp) { try { const R = respaldoArmar(); download(`Respaldo_antes_de_unir_proyectos_${R.f}.json`, R.json, 'application/json'); } catch (e) { console.error(e); } }
        const ts = Date.now(); ult.src.forEach(o => { const a = o.proyecto; o.proyecto = O.dst; (pendingOps[o.id] = pendingOps[o.id] || {}).proyecto = O.dst; S.log.push({ ts, usuario: S.actor, opId: o.id, etapa: 'gen', campo: 'proyecto', antes: a, despues: O.dst }); });
        S.users.forEach(u => { if ((u.proyectos || []).includes(O.src)) u.proyectos = [...new Set(u.proyectos.map(p => p === O.src ? O.dst : p))]; });
        ['empresas', 'dirProyecto', 'clProyecto'].forEach(k => { const m = { ...(S.params[k] || {}) }; if (m[O.src] && !m[O.dst]) m[O.dst] = m[O.src]; delete m[O.src]; S.params[k] = m; });
        S.params.aliasProy = { ...(S.params.aliasProy || {}), [hn(O.src)]: O.dst };
        if (ui.proy === O.src) ui.proy = O.dst;
        S.log.push({ ts, usuario: S.actor, opId: '—', etapa: 'gen', campo: 'unir_proyectos', antes: O.src, despues: `${O.dst} (${ult.src.length} clientes)` });
        commit(); toast(`✓ ${ult.src.length} clientes pasaron a ${O.dst}`); render(true); } });
    const dlg = $('#dlg'), res = dlg.querySelector('#pu-res');
    const draw = () => { ult = calc(); res.innerHTML = ult.html; const ok = dlg.querySelector('[data-m=ok]'); if (ok) ok.textContent = ult.ok ? `Unir ${ult.src.length} clientes` : 'Unir proyectos'; };
    dlg.querySelector('.dlg-b').onchange = (e) => { if (e.target.id === 'pu-src') O.src = e.target.value; if (e.target.id === 'pu-dst') O.dst = e.target.value; if (e.target.id === 'pu-resp') { O.resp = e.target.checked; return; } draw(); };
    draw();
  }
  /* ---- Resoluciones y cartas notariales: se preparan desde la ficha del cliente y se siguen hasta que el cliente firma o recibe ---- */
  const RS_K = 'crm-mg-resol';
  const rsLista = (o) => Array.isArray(o.resoluciones) ? o.resoluciones : [];
  const rsFin = (r) => r.t === 'carta' ? r.fEntrega : r.fFirma;
  const rsEstado = (r) => r.t === 'carta' ? (r.fEntrega ? 'Entregada al cliente' : r.fEnv ? 'Enviada a notaría' : 'Preparada') : (r.fPago ? 'Reembolsada' : r.fFirma ? 'Firmada por el cliente' : r.fEnv ? 'Enviada al cliente' : 'Preparada');
  const rsTipoL = (r) => r.t === 'carta' ? 'Carta notarial de resolución' : r.mod === 'tras' ? 'Resolución por mutuo acuerdo (traslado a otro departamento)' : 'Resolución por mutuo acuerdo (con devolución)';
  const rsCerrada = (r) => r.t === 'carta' ? !!r.fEntrega : r.mod === 'tras' ? !!r.fFirma : !!r.fPago;
  // tiempos: 1) preparar y lograr la firma o entrega · 2) solo en devoluciones: pagar el reembolso (plazo del contrato, por defecto 60 días hábiles)
  function rsFases(r) {
    const mk = (ini, fin, meta, l) => { const a = pd(ini), b = fin ? pd(fin) : today(); if (!a) return null; const dias = diasEntre(a, b < a ? a : b), enCurso = !fin; return { l, dias, meta, enCurso, sem: !meta ? '' : dias > meta ? 'rojo' : enCurso && dias >= meta * 0.8 ? 'amarillo' : 'verde' }; };
    const out = [mk(r.fGen, rsFin(r), +S.params.metaRes || 5, r.t === 'carta' ? 'De preparada a entregada' : 'De preparada a firmada')];
    if (r.t === 'mutuo' && r.mod === 'dev' && r.fFirma) out.push(mk(r.fFirma, r.fPago, +S.params.metaReem || 60, 'Reembolso al cliente'));
    return out.filter(Boolean);
  }
  const rsActual = (r) => { const f = rsFases(r); return f.length ? f[f.length - 1] : null; };
  const rsCasos = () => S.ops.flatMap(o => rsLista(o).map(r => ({ o, r })));
  const rsProd = (L) => prodDe(L.flatMap(r => rsFases(r)).map(f => ({ cerrado: !f.enCurso, dias: f.dias, meta: f.meta, vencido: f.sem === 'rojo' })));
  const rsMail = (o, r) => { const asunto = `${r.t === 'carta' ? 'Carta notarial de resolución' : 'Resolución de contrato por mutuo acuerdo'} · ${o.proyecto || ''} ${o.unidad ? 'Dpto. ' + o.unidad : ''}`.trim();
    const cuerpo = `Estimado(a) ${o.cliente || 'cliente'}:\n\nAdjuntamos ${r.t === 'carta' ? 'la carta notarial de resolución' : 'la resolución de contrato por mutuo acuerdo'} correspondiente a su ${o.unidad ? 'departamento ' + o.unidad : 'inmueble'}${o.proyecto ? ' del proyecto ' + o.proyecto : ''}, para su revisión${r.t === 'carta' ? '' : ' y firma'}.\n\nQuedamos atentos a cualquier consulta.\n\nÁrea de Contratos y Cobranzas`;
    return `mailto:${encodeURIComponent(o.email || '')}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`; };
  function rsFila(o, r) {
    const f = rsActual(r), est = rsEstado(r);
    return `<div class="rs-row"><div><b>${esc(rsTipoL(r))}</b> <span class="small muted">· preparada el ${fdate(r.fGen)}${r.por ? ' por ' + esc(r.por) : ''}</span>
      <div class="small">${esc(est)}${f ? ` · ${semDot(f.sem)} <b>${f.dias}</b> / ${f.meta} ${unidadDias()}${f.enCurso ? '' : ' (cerrado)'}${r.t === 'mutuo' && r.mod === 'dev' && r.fFirma && !r.fPago ? ' · falta pagar el reembolso' : ''}` : ''}${r.importe ? ` · ${money(r.importe)}` : ''}${r.solicita ? ` · pedida por ${esc(r.solicita)}` : ''}</div></div>
      <div class="rs-acts"><button class="btn sm" data-act="rs-estado" data-op="${o.id}" data-id="${r.id}">Actualizar avance</button>${r.d ? ` <button class="btn sm" data-act="rs-word" data-op="${o.id}" data-id="${r.id}">Descargar Word</button>` : ''} <a class="btn sm" href="${esc(rsMail(o, r))}" title="Abre tu correo con el mensaje listo; adjunta el Word descargado">Enviar por correo</a></div></div>`;
  }
  const resBar = (o) => { const L = rsLista(o);
    return `<div class="card rs-card"><div class="card-b"><div class="rs-top"><b>Resoluciones y cartas notariales ${tip('Resolución por mutuo acuerdo: cuando cliente y empresa acuerdan terminar el contrato (pega el correo de gerencia y el CRM llena los datos). Carta notarial: cuando el cliente incumplió y la empresa resuelve (cláusula sexta); funciona en cualquier etapa. Después de descargar, envía por correo o lleva a la notaría y toca Actualizar avance en cada paso.')}</b><span class="rs-btns"><button class="btn sm" data-act="rs-nueva" data-op="${o.id}">Resolución por mutuo acuerdo</button> <button class="btn sm" data-act="carta" data-op="${o.id}">Carta notarial de resolución${o.minuta ? '' : ' (subir minuta)'}</button></span></div>
      ${L.map(r => rsFila(o, r)).join('')}</div></div>`; };
  function rsAgregar(op, r) {
    op.resoluciones = [...rsLista(op), r]; (pendingOps[op.id] = pendingOps[op.id] || {}).resoluciones = op.resoluciones;
    S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'gen', campo: 'resolucion', antes: '', despues: `${rsTipoL(r)} preparada` }); commit(); rerenderOp(op.id);
  }
  const dnisDe = (op) => [op.dni, ...((op.minuta && op.minuta.compradores) || []).map(c => c.dni)].filter(Boolean).map(x => String(x).replace(/\D/g, '')).join(' ');
  const rsNum = (x) => Number(String(x || '').replace(/,/g, '')) || 0;
  function rsNueva(op) {
    const m = op.minuta || {}, mc = (m.compradores || []).filter(c => c.nombre), nomOrden = (x) => /,/.test(x || '') ? x.split(',').reverse().map(t => t.trim()).join(' ') : (x || ''), base = mc.length ? mc.slice(0, 2) : [{ trat: '', nombre: nomOrden(op.cliente), dni: op.dni || '', ec: '', domicilio: '' }];
    let prev = {}; try { prev = JSON.parse(localStorage.getItem(RS_K) || '{}'); } catch (e) { }
    const proy = (S.params.resolProy || {})[op.proyecto] || (prev.proy || {})[op.proyecto] || {}, emp = CLAUSULA.empresaDe(op);
    const v = (id) => ($('#' + id) || {}).value || '', val = (x) => esc(x == null ? '' : x);
    const tipoDoc = (c) => /^(DNI|CE|Pasaporte)$/.test(c.doc || '') ? c.doc : /[A-Za-z]/.test(c.dni || '') ? 'Pasaporte' : String(c.dni || '').replace(/\D/g, '').length > 8 || /^00/.test(c.dni || '') ? 'CE' : 'DNI';
    const compPartes = !!emp && base.every(c => c.nombre && c.dni), compCont = !!(m.fechaMinuta || op.fechaVenta) && !!op.unidad && !!(proy.ubic || m.dirLote) && !!op.proyecto;
    const comp = (c, i) => `<div class="cn-g3"><label>Nombre completo<input id="rs-n${i}" value="${val(c.nombre)}"></label><label>Trato<select id="rs-t${i}"><option value="Sr.">Sr.</option><option value="Sra." ${c.trat === 'Sra.' ? 'selected' : ''}>Sra.</option></select></label><label>Tipo de documento<select id="rs-k${i}">${['DNI', 'CE', 'Pasaporte'].map(k => `<option value="${k}" ${tipoDoc(c) === k ? 'selected' : ''}>${k === 'CE' ? 'Carné de Extranjería (CE)' : k}</option>`).join('')}</select></label></div><div class="cn-g3" style="margin-bottom:8px"><label>N° de documento<input id="rs-d${i}" value="${val(c.dni)}"></label><label>Estado civil<input id="rs-e${i}" value="${val(c.ec)}" placeholder="soltero, casado…"></label><label>Domicilio<input id="rs-m${i}" value="${val(c.domicilio)}"></label></div>`;
    const sec = (t, b, abre) => abre === undefined ? `<div class="cn-sec"><h4>${t}</h4>${b}</div>` : `<details class="cn-sec" ${abre ? 'open' : ''}><summary><b>${t}</b>${abre ? '' : ' <span class="small muted">· ya está completo; ábrelo solo para revisar o cambiar</span>'}</summary><div style="margin-top:10px">${b}</div></details>`;
    modal({ title: `Resolución por mutuo acuerdo · ${op.cliente}`, ok: 'Descargar Word', wide: true,
      body: `<div class="form cn-form">
        ${sec('Pega el correo de gerencia (opcional)', `<textarea id="rs-mail" rows="4" style="width:100%" placeholder="Pega aquí el correo que pidió la resolución: el CRM busca el importe a reembolsar, la cuenta, el CCI y el banco."></textarea><p style="margin:6px 0 0"><button type="button" class="btn sm" id="rs-leer">Leer el correo</button> <span class="small muted" id="rs-leido"></span></p>`)}
        ${sec('1. Tipo', `<label>¿Qué se acordó con el cliente?<select id="rs-mod"><option value="dev">Devolverle dinero (con o sin penalidad)</option><option value="tras">Pasar lo pagado a otro departamento</option></select></label>`)}
        ${sec('2. Importes y cuenta de destino', `<div class="cn-g2"><label>Importe abonado por el cliente (S/)<input id="rs-ab" inputmode="decimal"></label><label class="rs-dev">Importe a reembolsar (S/)<input id="rs-re" inputmode="decimal"></label></div><p class="small muted rs-dev" id="rs-pen" style="margin:4px 0 8px"></p>
          <div class="rs-dev"><div class="cn-g2"><label>Banco<input id="rs-bn" placeholder="Ej.: Banco Pichincha"></label><label>N° de cuenta<input id="rs-cu" inputmode="numeric"></label><label>CCI (20 dígitos, opcional)<input id="rs-ci" inputmode="numeric"></label><label>Titular de la cuenta<input id="rs-ti" placeholder="Debe ser el mismo cliente"></label></div></div>
          <div class="rs-tras" style="display:none"><div class="cn-g2"><label>Nuevo departamento<input id="rs-nd" placeholder="Ej.: Departamento N° A2002"></label><label>Nuevo proyecto<input id="rs-np"></label></div></div>`)}
        ${sec('3. Partes (cliente y empresa)', `<label>Empresa vendedora<select id="rs-emp">${emp ? '' : '<option value="">— elige la empresa —</option>'}${CLAUSULA.EMPRESAS.map(e => `<option value="${esc(e.razon)}" ${emp && emp.razon === e.razon ? 'selected' : ''}>${esc(e.razon)}</option>`).join('')}</select></label>
          <p class="small muted" style="margin:4px 0 8px">El RUC, la partida y el representante se completan solos según la empresa.</p>${base.map(comp).join('')}`, !compPartes)}
        ${sec('4. Contrato firmado', `<div class="cn-g2"><label>Fecha del contrato<input type="date" id="rs-fc" value="${val(m.fechaMinuta || op.fechaVenta || '')}"></label><label>Departamento<input id="rs-in" value="${val(op.unidad ? 'Departamento N° ' + op.unidad : '')}"></label><label>Proyecto<input id="rs-py" value="${val(op.proyecto)}"></label><label>Tipo de contrato<select id="rs-tc"><option value="futuro">Bien futuro</option><option value="inmueble" ${emp && emp.tipo === 'inmueble' ? 'selected' : ''}>Bien inmueble</option></select></label></div>
          <label style="margin-top:8px">Ubicación del inmueble <span class="cn-src">· se recuerda para este proyecto</span><textarea id="rs-ub" rows="2" placeholder="Ej.: a edificarse en Av. … N° …, Distrito de …, Provincia y Departamento de Lima">${val(proy.ubic || (m.dirLote ? 'ubicado en ' + m.dirLote : ''))}</textarea></label>
          <label style="margin-top:8px">Partidas electrónicas <span class="cn-src">· se recuerda para este proyecto</span><input id="rs-pa" value="${val(proy.partidas)}" placeholder="Ej.: la Partida Electrónica Nº 15910766"></label>`, !compCont)}
        ${sec('5. Fecha, ciudad y plazo del documento', `<div class="cn-g3"><label>Fecha del documento<input type="date" id="rs-f" value="${iso(today())}"></label><label>Ciudad<input id="rs-ci2" value="Lima"></label><label>Plazo de reembolso (días hábiles)<input id="rs-pl" type="number" min="1" value="60"></label></div><label style="margin-top:8px">Quién lo pidió (para el registro)<input id="rs-so" value="${val(prev.solicita)}" placeholder="Ej.: nombre de gerencia"></label>`, false)}
        <p class="small muted" style="margin:0">El texto sigue el modelo firmado por el área. Revísalo en Word antes de enviarlo al cliente.</p></div>`,
      onOk: () => {
        const mod = v('rs-mod'), ab = rsNum(v('rs-ab')), re = rsNum(v('rs-re')), rz = v('rs-emp'), E = CLAUSULA.EMPRESAS.find(e => e.razon === rz);
        const cs = base.map((c, i) => ({ trat: v('rs-t' + i), nombre: v('rs-n' + i).trim(), dni: v('rs-d' + i).trim(), doc: v('rs-k' + i), ec: v('rs-e' + i).trim(), domicilio: v('rs-m' + i).trim() }));
        const d = { mod, empresaRazon: rz, compradores: cs, fechaContrato: v('rs-fc'), inmueble: v('rs-in').trim(), proyecto: v('rs-py').trim(), tipoContrato: v('rs-tc'), ubicacion: v('rs-ub').trim(), partidas: v('rs-pa').trim(), abonado: ab, reembolso: mod === 'dev' ? re : 0,
          banco: v('rs-bn').trim(), cuenta: v('rs-cu').replace(/\s/g, ''), cci: v('rs-ci').replace(/\D/g, ''), titular: v('rs-ti').trim(), nuevoDpto: v('rs-nd').trim(), nuevoProy: v('rs-np').trim(), fecha: v('rs-f'), ciudad: v('rs-ci2').trim() || 'Lima', plazo: Number(v('rs-pl')) || 60 };
        d.empresa = E; const falta = RESOL.faltas(d); if (falta.length) { toast('Falta: ' + falta.join(', ')); return false; }
        if (d.cci && d.cci.length !== 20) { toast('El CCI debe tener 20 dígitos (o déjalo vacío)'); return false; }
        const norm = (x) => String(x || '').toUpperCase().normalize('NFD').replace(/[^A-Z ]/g, '').split(/\s+/).filter(Boolean).sort().join(' ');
        if (mod === 'dev' && d.titular && !cs.some(c => norm(c.nombre) === norm(d.titular)) && !confirm('La cuenta figura a nombre de "' + d.titular + '", que no coincide con el cliente. La resolución dice que la cuenta es del cliente. ¿Generar de todos modos?')) return false;
        if (rsLista(op).some(x => x.t === 'mutuo' && !rsCerrada(x)) && !confirm('Este cliente ya tiene una resolución por mutuo acuerdo en trámite. ¿Preparar otra?')) return false;
        try { prev.solicita = v('rs-so').trim(); prev.proy = { ...(prev.proy || {}), [op.proyecto]: { ubic: d.ubicacion, partidas: d.partidas } }; localStorage.setItem(RS_K, JSON.stringify(prev)); } catch (e) { }
        if (can('a_params')) { S.params.resolProy = { ...(S.params.resolProy || {}), [op.proyecto]: { ubic: d.ubicacion, partidas: d.partidas } }; }
        const dd = JSON.parse(JSON.stringify({ ...d, empresa: undefined }));
        toast('Generando el documento…');
        RESOL.docx(d).then(blob => {
          download(RESOL.nombreArchivo(d), blob);
          rsAgregar(op, JSON.parse(JSON.stringify({ id: 'R' + Date.now().toString(36), t: 'mutuo', mod, fGen: iso(today()), ts: Date.now(), por: S.actor, importe: mod === 'dev' ? re : ab, abonado: ab, solicita: v('rs-so').trim(), d: dd })));
          toast('✓ Resolución descargada: revísala en Word antes de enviarla al cliente');
        }).catch(e => { console.error(e); toast('No se pudo generar el documento: ' + e.message); });
      } });
    const dev = () => v('rs-mod') === 'dev';
    const ref = () => { const ab = rsNum(v('rs-ab')), re = rsNum(v('rs-re')); document.querySelectorAll('.rs-dev').forEach(x => x.style.display = dev() ? '' : 'none'); document.querySelectorAll('.rs-tras').forEach(x => x.style.display = dev() ? 'none' : ''); $('#rs-pen').textContent = ab && re ? (ab > re ? `Penalidad retenida: ${RESOL.money(ab - re)}.` : ab === re ? 'Se devuelve todo lo abonado (sin penalidad).' : 'El reembolso no puede ser mayor a lo abonado.') : ''; };
    ['rs-mod', 'rs-ab', 'rs-re'].forEach(id => { $('#' + id).addEventListener('input', ref); $('#' + id).addEventListener('change', ref); }); ref();
    $('#rs-leer').onclick = () => { const r = DEVOLUCION.leerCorreo(v('rs-mail')), set = (id, x) => { if (x) $('#' + id).value = x; }, ok = [];
      if (r.importe) { set('rs-re', r.importe.toFixed(2)); ok.push('importe a reembolsar'); } if (r.penalidad && r.importe && !v('rs-ab')) { set('rs-ab', (r.importe + r.penalidad).toFixed(2)); ok.push('importe abonado'); }
      if (r.cuenta) { set('rs-cu', r.cuenta); ok.push('cuenta'); } if (r.cci) { set('rs-ci', r.cci); ok.push('CCI'); } if (r.banco) { set('rs-bn', r.banco); ok.push('banco'); } if (r.titularCuenta) { set('rs-ti', r.titularCuenta); ok.push('titular'); }
      const dniOtro = r.dni && !dnisDe(op).includes(r.dni);
      $('#rs-leido').textContent = ok.length ? `Leído: ${ok.join(', ')}. Revísalo.${dniOtro ? ' Ojo: el DNI del correo no coincide con el del cliente.' : ''}` : 'No encontré datos en ese texto: complétalos a mano.'; ref(); };
  }
  // desde la pantalla: se busca al cliente y se abre la resolución
  function rsBuscar() {
    modal({ title: 'Nueva resolución por mutuo acuerdo', ok: '', cancel: 'Cerrar', body: `<div class="form"><p class="small muted" style="margin-top:0">Escribe el nombre, DNI, departamento o N° de operación del cliente y elígelo en la lista. Para una carta notarial, entra a la ficha del cliente.</p><input id="rs-q" type="search" placeholder="Buscar cliente…" autocomplete="off" style="width:100%"><div id="rs-res" style="margin-top:8px"></div></div>` });
    const q = $('#rs-q'), box = $('#rs-res');
    q.oninput = () => { const t = q.value.trim().toLowerCase(); if (t.length < 2) { box.innerHTML = ''; return; }
      const L = S.ops.filter(o => [o.cliente, o.dni, o.unidad, o.id, o.proyecto].join(' ').toLowerCase().includes(t)).slice(0, 8);
      box.innerHTML = L.length ? L.map(o => `<button type="button" class="btn" data-pick="${esc(o.id)}" style="display:block;width:100%;text-align:left;margin-bottom:6px">${esc(o.cliente)} <span class="small muted">· ${esc(o.proyecto || '')} ${esc(o.unidad || '')} · DNI ${esc(o.dni || '—')}</span></button>`).join('') : '<p class="small muted">No encontré clientes con ese dato.</p>'; };
    box.onclick = (e) => { const b = e.target.closest('[data-pick]'); if (!b) return; const op = getOp(b.dataset.pick); $('#dlg').close(); if (op) setTimeout(() => rsNueva(op), 50); };
    q.focus();
  }
  function rsWord(op, r) {
    if (!r.d) return toast('Esta carta se genera desde la minuta: usa “Carta notarial de resolución”');
    const d = { ...r.d, empresa: CLAUSULA.EMPRESAS.find(e => e.razon === r.d.empresaRazon) }; if (!d.empresa) return toast('No encuentro la empresa de esta resolución');
    RESOL.docx(d).then(b => { download(RESOL.nombreArchivo(d), b); toast('Word descargado'); }).catch(e => toast('No se pudo generar: ' + e.message));
  }
  function rsEstadoModal(op, r) {
    const carta = r.t === 'carta', dev = !carta && r.mod === 'dev', hoy = iso(today()), val = (x) => esc(x || '');
    const campos = carta ? [['fEnv', 'Enviada a la notaría', 'rs-a'], ['fEntrega', 'Entregada al cliente (cargo de la notaría)', 'rs-b']] : [['fEnv', 'Enviada al cliente', 'rs-a'], ['fFirma', 'Firmada por el cliente', 'rs-b'], ...(dev ? [['fPago', 'Reembolso pagado', 'rs-c']] : [])];
    const sig = campos.find(([k]) => !r[k]);
    modal({ title: `${rsTipoL(r)} · ${op.cliente}`, ok: 'Guardar avance',
      body: `<div class="form"><p class="small muted" style="margin-top:0">Escribe la fecha en que ocurrió cada paso. Lo que dejes vacío sigue pendiente.${sig ? ` El siguiente paso es: <b>${esc(sig[1])}</b> (ya viene con la fecha de hoy).` : ''}</p>
        ${campos.map(([k, l, id]) => `<label>${l}<input type="date" id="${id}" max="${hoy}" value="${val(r[k] || (sig && sig[0] === k ? hoy : ''))}"></label>`).join('')}<label>Observación (opcional)<input id="rs-ob" value="${val(r.obs)}"></label>
        ${isAdmin() ? '<p style="margin:8px 0 0"><button type="button" class="btn sm" id="rs-del">Eliminar este registro</button></p>' : ''}</div>`,
      onOk: () => {
        const v = (id) => ($('#' + id) || {}).value || '', nv = { obs: v('rs-ob').trim() }; campos.forEach(([k, , id]) => { nv[k] = v(id); });
        const orden = (carta ? ['fGen', 'fEnv', 'fEntrega'] : ['fGen', 'fEnv', 'fFirma', 'fPago']), fechas = { ...r, ...nv };
        for (const k of campos.map(c => c[0])) { const x = fechas[k]; if (x && (pd(x) > today() || !(pd(x).getTime() === pd(x).getTime()))) { toast('Hay una fecha que no es válida o es futura'); return false; } }
        let ult = ''; for (const k of orden) { const x = fechas[k]; if (!x) continue; if (ult && x < ult) { toast('Las fechas deben ir en orden: preparada, enviada, firmada, reembolsada'); return false; } ult = x; }
        const antes = rsEstado(r); Object.assign(r, nv); if (!r.fPago) delete r.fPago; Object.keys(r).forEach(k => { if (r[k] === '' || r[k] == null) delete r[k]; });
        (pendingOps[op.id] = pendingOps[op.id] || {}).resoluciones = op.resoluciones;
        S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'gen', campo: 'resolucion', antes, despues: rsEstado(r) }); commit(); rerenderOp(op.id); toast('Avance guardado: ' + rsEstado(r));
      } });
    const del = $('#rs-del'); if (del) del.onclick = () => { if (!confirm('¿Eliminar este registro? No se puede deshacer.')) return; op.resoluciones = rsLista(op).filter(x => x.id !== r.id); (pendingOps[op.id] = pendingOps[op.id] || {}).resoluciones = op.resoluciones; S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'gen', campo: 'resolucion', antes: rsTipoL(r), despues: 'Eliminada' }); commit(); $('#dlg').close(); rerenderOp(op.id); };
  }
  /* ---- Pantalla Resoluciones y cartas: todos los trámites, con tiempos y semáforo ---- */
  function rsRows() {
    const F = flt('resoluciones', { t: '', e: '', m: '' });
    return rsCasos().filter(({ o, r }) => (!F.t || (F.t === 'carta' ? r.t === 'carta' : F.t === 'dev' ? r.t === 'mutuo' && r.mod === 'dev' : r.t === 'mutuo' && r.mod === 'tras')) && (!F.e || (F.e === 'curso' ? !rsCerrada(r) : F.e === 'venc' ? rsFases(r).some(f => f.enCurso && f.sem === 'rojo') : rsCerrada(r))) && (!F.m || String(r.fGen).slice(0, 7) === F.m))
      .sort((a, b) => (rsCerrada(a.r) - rsCerrada(b.r)) || String(b.r.fGen).localeCompare(String(a.r.fGen)));
  }
  function vResoluciones() {
    const id = 'rg-rs', F0 = flt('resoluciones', { t: '', e: '', m: '' }), todos = rsCasos(), U = unidadDias(), mP = metaProd();
    const build = () => {
      const L = rsRows(), curso = todos.filter(x => !rsCerrada(x.r)), venc = todos.filter(x => rsFases(x.r).some(f => f.enCurso && f.sem === 'rojo')), porPagar = todos.filter(x => x.r.t === 'mutuo' && x.r.mod === 'dev' && x.r.fFirma && !x.r.fPago);
      const P = rsProd(todos.map(x => x.r)), kpi = (n, l, c) => `<div class="kpi card ${c || ''}"><div><div class="n">${n}</div><div class="l">${l}</div></div></div>`;
      const cols = [{ h: 'Cliente', s: x => x.o.cliente, f: x => opLink(x.o) }, { h: 'Trámite', s: x => rsTipoL(x.r), f: x => esc(rsTipoL(x.r)) }, { h: 'Preparada', s: x => x.r.fGen, f: x => fdate(x.r.fGen) + (x.r.por ? `<div class="small muted">${esc(x.r.por)}</div>` : '') },
        { h: 'Avance', s: x => rsEstado(x.r), f: x => `${esc(rsEstado(x.r))}${x.r.obs ? `<div class="small muted">${esc(x.r.obs)}</div>` : ''}` },
        { h: 'Tiempo', cls: 'r', s: x => { const f = rsActual(x.r); return f ? f.dias : -1; }, f: x => { const f = rsActual(x.r); return f ? `<span class="nowrap">${semDot(f.sem)} <b>${f.dias}</b> / ${f.meta} d</span><div class="small muted">${esc(f.l)}${f.enCurso ? ' · en curso' : ''}</div>` : '<span class="muted">—</span>'; } },
        { h: 'Importe', cls: 'r', s: x => Number(x.r.importe) || 0, f: x => x.r.importe ? `<b>${money(x.r.importe)}</b>` : '<span class="muted">—</span>' },
        { h: '', cls: 'nowrap', f: x => `<button class="btn sm" data-act="rs-estado" data-op="${x.o.id}" data-id="${x.r.id}">Actualizar</button> <a class="btn sm" href="${esc(rsMail(x.o, x.r))}">Correo</a>` }];
      return `<div class="kpis ops-kpis">${kpi(curso.length, 'Trámites en curso', curso.length ? 'warn' : '')}${kpi(venc.length, `Pasaron su meta de tiempo`, venc.length ? 'warn' : '')}${kpi(porPagar.length, `Firmadas con reembolso por pagar · ${money(porPagar.reduce((t, x) => t + (Number(x.r.importe) || 0), 0))}`)}${kpi(P.productividad == null ? '—' : P.productividad + '%', `Productividad · eficacia ${P.eficacia ?? '—'}% × eficiencia ${P.eficiencia ?? '—'}% (meta ${mP}%)`)}</div>
        ${can('a_params') ? `<p class="small muted" style="margin:0 0 10px">Metas: preparar y lograr la firma o entrega en <input type="number" min="1" value="${+S.params.metaRes || 5}" data-pk="metaRes" style="width:60px"> ${U} · pagar el reembolso en <input type="number" min="1" value="${+S.params.metaReem || 60}" data-pk="metaReem" style="width:60px"> ${U} (plazo del contrato).</p>` : ''}
        <div class="ops-tw">${tbl(id + '-t', cols, L, todos.length ? 'No hay trámites con ese filtro.' : 'Aún no hay resoluciones ni cartas. Se preparan desde la ficha de cada cliente.')}</div>`;
    };
    const sel = (k, label, opts) => `<select data-f="resoluciones" data-k="${k}" data-r="${id}"><option value="">${label}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(F0[k]) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `${pageHead('Resoluciones y cartas', 'Resoluciones por mutuo acuerdo y cartas notariales que se envían a los clientes.', `<button class="btn pri" data-act="rs-buscar">Nueva resolución</button> <button class="btn" data-act="rs-excel">Descargar Excel</button>`,
      'Aquí ves <b>todos los trámites</b> de resolución de contrato. Cada uno se prepara desde la ficha del cliente (botones “Resolución por mutuo acuerdo” y “Carta notarial de resolución”). <b>Tiempo:</b> corre desde que se prepara hasta que el cliente firma o recibe; en las devoluciones corre un segundo plazo hasta pagar el reembolso. El semáforo se pone amarillo al llegar al 80 % de la meta y rojo al pasarla. Productividad = eficacia × eficiencia, igual que en todo el CRM. <b>Para avanzar un trámite</b> toca “Actualizar” y pon la fecha del paso.')}
      <div class="filters">${sel('t', 'Todos los trámites', [['dev', 'Mutuo acuerdo con devolución'], ['tras', 'Mutuo acuerdo con traslado'], ['carta', 'Carta notarial']])}${sel('e', 'Todos los estados', [['curso', 'En curso'], ['venc', 'Pasaron la meta'], ['cerr', 'Cerrados']])}${sel('m', 'Todos los meses', [...new Set(todos.map(x => String(x.r.fGen).slice(0, 7)))].sort().reverse().map(m => [m, mesLargo(m)]))}</div>
      ${region(id, build)}`;
  }
  function rsExcel() {
    const L = rsRows(), d = L.map(({ o, r }) => { const f = rsActual(r), f1 = rsFases(r)[0]; return { Cliente: o.cliente, DNI: o.dni || '', Proyecto: o.proyecto || '', Unidad: o.unidad || '', Trámite: rsTipoL(r), Preparada: r.fGen ? xlDate(r.fGen) : '', Enviada: r.fEnv ? xlDate(r.fEnv) : '', [r.t === 'carta' ? 'Entregada' : 'Firmada']: rsFin(r) ? xlDate(rsFin(r)) : '', Reembolsada: r.fPago ? xlDate(r.fPago) : '', Avance: rsEstado(r), 'Días (trámite actual)': f ? f.dias : '', Meta: f ? f.meta : '', Semáforo: f ? (f.sem === 'verde' ? 'Verde' : f.sem === 'amarillo' ? 'Amarillo' : 'Rojo') : '', 'Días hasta firma/entrega': f1 ? f1.dias : '', 'Importe abonado (S/)': r.abonado || '', 'Importe a reembolsar (S/)': r.t === 'mutuo' && r.mod === 'dev' ? r.importe || '' : '', 'Preparó': r.por || '', 'Pedido por': r.solicita || '', Observación: r.obs || '' }; });
    const ws = XLSX.utils.json_to_sheet(d.length ? d : [{ 'Sin datos': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' }); ws['!cols'] = [34, 12, 18, 10, 40, 12, 12, 12, 12, 24, 10, 8, 10, 12, 16, 16, 18, 20, 30].map(w => ({ wch: w })); ws['!autofilter'] = { ref: ws['!ref'] };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Resoluciones y cartas'); XLSX.writeFile(wb, `Resoluciones_y_cartas_${iso(today())}.xlsx`, { cellDates: true }); toast(`Excel con ${L.length} trámites`);
  }
  function vSinAcceso() { return `<div class="card"><div class="empty">Tu usuario no tiene acceso a esta pantalla.<br>Pídele al administrador que la active.<br><br><a class="btn pri" href="#/resumen">Ir al inicio</a></div></div>`; }

  /* ---- Etapa ---- */
  const SCOLS = {
    cob: [
      { h: 'Banco', f: r => esc(r.o.banco || '—'), s: r => r.o.banco }, { h: 'Inicio cobranza', f: r => fdate(r.o.cob_fInicio) || '—', s: r => r.o.cob_fInicio },
      { h: 'Por recibir', cls: 'r', f: r => money(r.o.cob_porRecibir || 0), s: r => r.o.cob_porRecibir || 0 }, { h: 'Días atención', cls: 'r', f: r => r.d.cobDiasAt ?? '—', s: r => r.d.cobDiasAt }],
    con: [
      { h: 'Atención', f: r => `<span class="nowrap">${esc(r.d.conEstado.charAt(0) + r.d.conEstado.slice(1).toLowerCase())}</span>`, s: r => r.d.conEstado }, { h: 'Firmas', f: r => esc(r.d.conFirma.replace('PENDIENTE', 'Pend.').replace('FIRMAS COMPLETAS', 'Completas')), s: r => r.d.conFirma },
      { h: 'Kardex', f: r => esc(r.o.con_estadoKardex || '—'), s: r => r.o.con_estadoKardex }, { h: 'Plazo', f: r => `${r.d.conDias ?? '—'}d ${cumpBadge(r.d.conCump)}`, s: r => r.d.conDias }],
    fin: [
      { h: 'Aplica', f: r => esc(r.o.fin_tipo || 'Por definir'), s: r => r.o.fin_tipo }, { h: 'Solicitud', f: r => fdate(r.o.fin_fSolicitud) || '—', s: r => r.o.fin_fSolicitud },
      { h: 'Vencimiento', f: r => fdate(r.o.fin_fVenc) || '—', s: r => r.o.fin_fVenc }, { h: 'Semáforo', f: r => semBadge(r.d.semCF || r.d.semMin) }],
    for: [
      { h: 'Lev. hipoteca', f: r => esc(r.o.for_aplicaLev || '—'), s: r => r.o.for_aplicaLev }, { h: 'Ingreso notaría', f: r => fdate(r.o.for_fIngresoNotaria) || '—', s: r => r.o.for_fIngresoNotaria },
      { h: 'Inscripción', f: r => fdate(r.o.for_fInscripcion) || '—', s: r => r.o.for_fInscripcion }, { h: 'Semáforo notarial', f: r => semBadge(r.d.semNot) }],
    pos: [
      { h: 'Derivado', f: r => esc(r.o.pos_derivado || '—'), s: r => r.o.pos_derivado }, { h: 'Entregada', f: r => esc(r.o.pos_entregada || '—'), s: r => r.o.pos_entregada }]
  };

  function vEtapa(key) {
    if (!verEtapa(key)) return vSinAcceso();
    const st = STAGE[key], F = flt('etapa-' + key, { estado: 'actual', resp: '', proy: '', q: '' }), id = 'rg-etapa';
    const owners = [...new Set([...S.users.filter(u => u.stage === key).map(u => u.name), ...S.ops.map(o => st.ownerKey ? o[st.ownerKey] : st.fixedOwner).filter(Boolean)])];
    const build = () => {
      const all = rows().filter(r => (!F.proy || r.o.proyecto === F.proy) && (!F.resp || r.d.owner[key] === F.resp) && match(r, F.q));
      const cnt = { actual: 0, culminada: 0, porllegar: 0, espera: 0, todas: all.length }; all.forEach(r => cnt[r.d.state[key]]++);
      const list = F.estado === 'todas' ? all : all.filter(r => r.d.state[key] === F.estado);
      const cols = [
        { h: 'Cliente', f: r => opLink(r.o), s: r => r.o.cliente }, { h: 'Responsable', f: r => respCell(r.d.owner[key]), s: r => r.d.owner[key] },
        { h: 'Estado', f: r => stateChip(r.d.state[key]), s: r => r.d.state[key] }, ...SCOLS[key],
        { h: 'Avance', f: r => bar(r.d.progress[key]), s: r => r.d.progress[key] },
        { h: 'Siguiente paso', f: r => r.d.state[key] === 'culminada' ? '<span class="muted">—</span>' : esc((r.d.check[key].find(x => !x.done) || { label: st.accion }).label), },
        { h: 'Alerta', f: r => r.d.etapa === key ? alertBadge(r.d.alerta) : '<span class="muted">—</span>', s: r => r.d.alerta }];
      const chip = (v, l) => `<button class="chipb ${F.estado === v ? 'on' : ''}" data-act="chip" data-v="etapa-${key}" data-k="estado" data-val="${v}" data-r="${id}">${l}<b>${cnt[v]}</b></button>`;
      return `<div class="chips" style="margin-bottom:12px">${chip('actual', 'En curso en esta etapa')}${key === 'for' && cnt.espera ? chip('espera', 'En espera · bien futuro') : ''}${chip('culminada', 'Culminadas')}${chip('porllegar', 'Por llegar')}${chip('todas', 'Todas')}</div>${tbl(id, cols, list)}`;
    };
    return `<div class="crumb muted"><a href="#/resumen">Resumen</a> / Etapas</div>
    ${pageHead(`<span style="color:${colVar(key)}">Etapa ${st.n}</span> · ${st.name}`, esc(st.desc), key === 'pos' ? `<a class="btn" href="${ACTAS_URL}" target="_blank" rel="noopener">Generador de actas ↗</a>` : '', `${key === 'pos' ? 'Para un acta con los datos ya llenos, ábrela desde la ficha del cliente → 5 Postventa → "Generar acta de entrega". ' : ''}Cada fila es un cliente. <b>En curso</b> = está en esta etapa ahora; <b>Culminadas</b> = ya la cerró; <b>Por llegar</b> = aún no llega. La barra de avance muestra cuántos pasos de la etapa están hechos. Toca el nombre para abrir su ficha.`)}
    <div class="filters">
      <input type="search" placeholder="Buscar cliente, DNI, proyecto, unidad…" value="${esc(F.q)}" data-f="etapa-${key}" data-k="q" data-r="${id}">
      <select data-f="etapa-${key}" data-k="resp" data-r="${id}"><option value="">Todos los responsables</option><option value="Sin asignar" ${F.resp === 'Sin asignar' ? 'selected' : ''}>Sin asignar</option>${owners.map(n => `<option ${F.resp === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <select data-f="etapa-${key}" data-k="proy" data-r="${id}"><option value="">Todos los proyectos</option>${uniq(o => o.proyecto).map(p => `<option ${F.proy === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
    </div>
    <details class="card info" style="margin-bottom:14px"><summary>Quién trabaja aquí y qué se hace</summary><div class="card-b" style="display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start"><div style="flex:1;min-width:260px"><h3>Quiénes trabajan esta etapa</h3><div style="margin-top:6px">${S.users.filter(u => u.stage === key).map(u => `<span class="badge plain" style="margin:0 6px 4px 0">${userLink(u.name)} · ${userStats(u).cartera} en cartera</span>`).join('') || '<span class="muted">Sin usuarios asignados</span>'}</div></div>
      <div style="flex:2;min-width:300px"><h3>Funciones de la etapa</h3><ul class="plain small" style="margin-top:6px">${st.funciones.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div></div></details>
    ${region(id, build)}`;
  }

  /* ---- Usuarios ---- */
  function vUsuarios() {
    return `${pageHead('Equipo', 'Cada persona, su etapa y lo que tiene en cartera.', `<button class="btn pri" data-act="user-add">+ Agregar usuario</button>`, 'Cada tarjeta es una persona del equipo. Los números muestran cuántos expedientes tiene ahora (<b>en cartera</b>), cuántos son urgentes y cuántos ya cerró. Toca una tarjeta para ver qué hace y qué le falta.')}
    ${equipoDatosHtml()}<div class="grid ucards">${S.users.map(u => {
      const st = userStats(u), k = u.stage;
      return `<a class="card ucard" href="#/usuario/${encodeURIComponent(u.name)}" style="--sc:${colVar(k)}">
        <div style="display:flex;gap:12px;align-items:center"><span class="avatar">${initials(u.name)}</span><div><b>${esc(u.name)}</b><div class="small muted">${esc(u.rol || '')}</div></div></div>
        <div style="margin-top:10px">${k === JEFATURA ? '<span class="sbadge" style="--sc:var(--c-jef)">Supervisa todas las etapas</span>' : sbadge(k)}</div>
        <div class="nums">${k === JEFATURA ? `<div><b>${S.ops.length}</b><span class="small muted">expedientes</span></div>` : `<div><b>${st.cartera}</b><span class="small muted">en cartera</span></div><div><b style="color:${st.crit ? 'var(--rojo)' : 'inherit'}">${st.crit}</b><span class="small muted">críticos</span></div><div><b>${st.cul}</b><span class="small muted">culminados</span></div>`}<div><b>${st.seg}</b><span class="small muted">seguim.</span></div></div></a>`;
    }).join('')}</div>
    <h2 style="margin:22px 0 10px">Gestionar equipo</h2>${usersTable()}`;
  }
  function usersTable() {
    return tbl('rg-users', [
      { h: 'Nombre', f: u => userLink(u.name), s: u => u.name }, { h: 'Rol', f: u => esc(u.rol || '') },
      { h: 'Etapa', f: u => u.stage === JEFATURA ? 'Jefatura' : sbadge(u.stage), s: u => u.stage },
      { h: 'Proyectos a cargo', f: u => (u.proyectos || []).length ? esc(u.proyectos.join(', ')) : '<span class="muted">—</span>' },
      { h: 'En cartera', cls: 'r', f: u => userStats(u).cartera, s: u => userStats(u).cartera },
      { h: '', cls: 'r nowrap', f: u => `<button class="btn sm" data-act="user-edit" data-u="${esc(u.name)}">Editar</button> <button class="btn sm danger" data-act="user-del" data-u="${esc(u.name)}">Quitar</button>` }], S.users);
  }

  function activityOf(name) {
    const items = [], u = name && user(name), ns = name ? [name, ...((u && u.antes) || [])] : null;
    S.log.filter(l => !ns || ns.includes(l.usuario)).forEach(l => items.push({ ts: l.ts, op: l.opId, usuario: l.usuario, tipo: 'Cambio', etapa: l.etapa, txt: `${FIELD_LABEL[l.campo] || l.campo}: ${fmtVal(l.campo, l.antes)} → ${fmtVal(l.campo, l.despues)}` }));
    S.seguimientos.filter(s => !name || s.usuario === name).forEach(s => items.push({ ts: s.ts, op: s.opId, usuario: s.usuario, tipo: s.tipo, etapa: s.etapa, txt: s.nota + (s.proxima ? ` — Próxima: ${s.proxima}` : '') }));
    return items.sort((a, b) => b.ts - a.ts);
  }
  const activityCols = (showUser) => [
    { h: 'Cuándo', f: a => new Date(a.ts).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }), s: a => a.ts },
    ...(showUser ? [{ h: 'Usuario', f: a => userLink(a.usuario), s: a => a.usuario }] : []),
    { h: 'Cliente', f: a => { const o = getOp(a.op); return o ? `<a href="#/cliente/${o.id}">${esc(o.cliente)}</a>` : esc(a.op); } },
    { h: 'Tipo', f: a => `<span class="badge plain gris">${esc(a.tipo)}</span>` }, { h: 'Etapa', f: a => STAGE[a.etapa] ? sbadge(a.etapa) : '—' }, { h: 'Detalle', f: a => esc(a.txt) }];

  function vUsuario(name) {
    const u = user(name); if (!u) return `<div class="empty">Usuario no encontrado. <a href="#/usuarios">Volver al equipo</a></div>`;
    const k = u.stage, T = ui.tab['u-' + name] || 'pend', st = userStats(u);
    if (k === JEFATURA) {
      return `<div class="crumb muted"><a href="#/usuarios">Equipo</a> / ${esc(u.name)}</div>
      ${pageHead(esc(u.name), esc(u.rol))}
      <div class="card"><div class="card-b"><h3>Qué hace</h3><ul class="plain" style="margin-top:6px"><li>Supervisa las 5 etapas del expediente desde la <a href="#/resumen">Torre de control</a>.</li><li>Reasigna expedientes y resuelve cuellos de botella (legal, banco, notaría, cliente).</li><li>Revisa la agenda de seguimientos vencidos de todo el equipo.</li><li>Define plazos (SLA) y el equipo en <a href="#/config">Configuración</a>.</li></ul></div></div>
      <h2 style="margin:22px 0 10px">Equipo</h2>${region('rg-carga', () => loadTable('rg-carga'))}
      <h2 style="margin:22px 0 10px">Actividad reciente del equipo</h2>${tbl('rg-act-all', activityCols(true), activityOf().slice(0, 60), 'Todavía no hay actividad registrada. Cada cambio o seguimiento aparecerá aquí.')}`;
    }
    const s = STAGE[k];
    const mine = rows().filter(r => r.d.owner[k] === name);
    const cartera = mine.filter(r => r.d.state[k] === 'actual'), cul = mine.filter(r => r.d.state[k] === 'culminada');
    const pool = s.ownerKey ? rows().filter(r => r.d.state[k] === 'actual' && r.d.owner[k] === 'Sin asignar') : [];
    const tab = (v, l, n) => `<button class="tab ${T === v ? 'on' : ''}" data-act="tab" data-t="u-${esc(name)}" data-val="${v}">${l}${n != null ? ` <span class="muted">(${n})</span>` : ''}</button>`;
    const base = [{ h: 'Cliente', f: r => opLink(r.o), s: r => r.o.cliente }, { h: 'Proyecto', f: r => esc(r.o.proyecto || '—'), s: r => r.o.proyecto }];
    let body;
    if (T === 'pend') {
      body = tbl('rg-u-pend', [...base, ...SCOLS[k].slice(0, 2), { h: 'Qué falta hacer', f: r => esc(r.d.siguiente) }, { h: 'Avance', f: r => bar(r.d.progress[k]), s: r => r.d.progress[k] }, { h: 'Alerta', f: r => alertBadge(r.d.alerta), s: r => r.d.alerta }], cartera, 'No tiene expedientes en cartera.')
        + (pool.length ? `<h2 style="margin:20px 0 8px">Sin asignar en ${s.name} <span class="muted small">(${pool.length}) — disponibles para tomar</span></h2>${tbl('rg-u-pool', [...base, { h: 'Siguiente paso', f: r => esc(r.d.siguiente) }, { h: '', cls: 'r', f: r => `<button class="btn sm pri" data-act="tomar" data-op="${r.o.id}" data-u="${esc(name)}">Tomar</button>` }], pool.slice(0, 60))}${pool.length > 60 ? `<p class="small muted">Mostrando 60 de ${pool.length}.</p>` : ''}` : '');
    } else if (T === 'cul') body = tbl('rg-u-cul', [...base, { h: 'Etapa actual del expediente', f: r => r.d.etapa === 'cerrado' ? 'Cerrado' : sbadge(r.d.etapa) }, { h: 'Responsable actual', f: r => respCell(r.d.responsable) }], cul, 'Aún no ha culminado expedientes.');
    else body = tbl('rg-u-act', activityCols(false), activityOf(name).slice(0, 100), 'Este usuario todavía no registró cambios ni seguimientos.');
    return `<div class="crumb muted"><a href="#/usuarios">Equipo</a> / ${esc(u.name)}</div>
    <div style="display:flex;gap:14px;align-items:center;margin-bottom:18px;--sc:${colVar(k)}"><span class="avatar" style="width:52px;height:52px;font-size:18px">${initials(u.name)}</span><div><h1>${esc(u.name)}</h1><div class="muted">${esc(u.rol || s.rol)} · ${sbadge(k)}</div></div></div>
    <div class="grid kpis">
      <div class="card kpi"><div class="n">${st.cartera}</div><div class="l">En cartera</div></div><div class="card kpi bad"><div class="n">${st.crit}</div><div class="l">Alerta inmediata</div></div>
      ${k === 'con' ? `<div class="card kpi warn"><div class="n">${st.fuera}</div><div class="l">Fuera de plazo</div></div>` : ''}
      <div class="card kpi"><div class="n">${st.cul}</div><div class="l">Culminados</div></div><div class="card kpi"><div class="n">${st.seg}</div><div class="l">Seguimientos pendientes</div></div><div class="card kpi"><div class="n">${st.act7}</div><div class="l">Acciones (7 días)</div></div></div>
    <div class="card" style="margin-top:14px"><div class="card-b"><h3>Qué hace en ${s.name}</h3><p class="muted small" style="margin:2px 0 6px">${esc(s.desc)}</p><ul class="plain">${s.funciones.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div></div>
    <div class="tabs">${tab('pend', 'En cartera', cartera.length)}${tab('cul', 'Culminados', cul.length)}${tab('act', 'Actividad')}</div>${body}`;
  }

  /* ---- Clientes ---- */
  function miniSteps(r) { return `<div style="display:flex;gap:4px">${STAGES.map(s => { const st = r.d.state[s.key]; return `<span title="${s.name}: ${st}" style="width:22px;height:8px;border-radius:4px;background:${st === 'culminada' ? 'var(--verde)' : st === 'actual' ? colVar(s.key) : 'var(--gris-bg)'}"></span>`; }).join('')}</div>`; }
  function vClientes() {
    const F = flt('clientes', { q: '', etapa: '', alerta: '', proy: '', banco: '', sin: '' }), id = 'rg-cli';
    const build = () => {
      const list = rows(true).filter(r => match(r, F.q) && (!F.etapa || r.d.etapa === F.etapa) && (!F.alerta || r.d.alerta === F.alerta) && (!F.proy || r.o.proyecto === F.proy) && (!F.banco || r.o.banco === F.banco) && (!F.sin || (r.d.etapa !== 'cerrado' && r.d.responsable === 'Sin asignar')));
      return `<p class="small muted" style="margin:0 0 8px">${list.length} de ${S.ops.length} clientes</p>` + tbl(id, [
        { h: 'Cliente', f: r => opLink(r.o) + (pendienteIngreso(r.o) ? ` <span class="badge amar">${r.o.aprob.estado === 'observado' ? '↩Ingreso observado' : 'Ingreso por aprobar'}</span>` : ''), s: r => r.o.cliente }, { h: 'Banco', f: r => esc(r.o.banco || '—'), s: r => r.o.banco }, { h: 'Precio', cls: 'r', f: r => money(r.o.precio), s: r => r.o.precio || 0 },
        { h: 'Recorrido', f: r => miniSteps(r), s: r => r.d.hechas }, { h: 'Etapa actual', f: r => r.d.etapa === 'cerrado' ? '<span class="badge verde">Cerrado</span>' : sbadge(r.d.etapa), s: r => r.d.etapa },
        { h: 'Responsable', f: r => respCell(r.d.responsable), s: r => r.d.responsable }, { h: 'Siguiente paso', f: r => esc(r.d.siguiente) }, { h: 'Alerta', f: r => alertBadge(r.d.alerta), s: r => r.d.alerta }], list);
    };
    const sel = (k, label, opts) => `<select data-f="clientes" data-k="${k}" data-r="${id}"><option value="">${label}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${F[k] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `${pageHead('Clientes', 'Seguimiento de cada cliente a lo largo de las 5 etapas.', `<button class="btn" data-act="evolta" title="Llena los datos del cliente con el estado de cuenta descargado de Evolta">Cargar PDF Evolta</button> <button class="btn pri" data-act="newop">+ Nuevo cliente</button>`, 'Busca por nombre, DNI o proyecto. La barra de colores muestra por cuáles etapas ya pasó el cliente (verde = lista, color = etapa actual, gris = falta).')}
    <div class="filters"><input type="search" placeholder="Buscar cliente, DNI, ID, proyecto…" value="${esc(F.q)}" data-f="clientes" data-k="q" data-r="${id}">
      ${sel('etapa', 'Todas las etapas', [...STAGES.map(s => [s.key, s.name]), ['cerrado', 'Cerrado']])}${sel('proy', 'Todos los proyectos', uniq(o => o.proyecto).map(p => [p, p]))}
      <details class="fe cli-mas" ${F.alerta || F.sin || F.banco ? 'open' : ''}><summary>Más filtros</summary><div class="filters" style="margin-top:6px">${sel('alerta', 'Todas las alertas', ['Inmediato', 'Por acumulación', 'Bajo control', 'Cerrado'].map(a => [a, ALERT_LABEL[a]]))}${sel('sin', 'Con o sin responsable', [['1', 'Solo sin responsable']])}${sel('banco', 'Todos los bancos', uniq(o => o.banco).map(p => [p, p]))}</div></details></div>
    ${region(id, build)}`;
  }

  /* ---- Ficha de cliente ---- */
  // rótulo de un campo: obligatorio, estimado / no ubicado y el botón 
  function rotuloExtras(op, f) {
    const v = op[f.k] ?? '', oblig = faltantes(op).out.find(x => x.k === f.k), nfI = infoDe(op, f.k);
    const btn = f.t !== 'owner' && f.t !== 'textarea' && (nfI || ((f.t === 'date' || oblig) && v === '')) ? ` <button type="button" class="nf-btn" data-act="dato-nf" data-op="${op.id}" data-k="${f.k}" title="¿No encuentras este dato?">No lo encuentro</button>` : '';
    const tag = nfI ? (nfI.tipo === 'estimada' ? ` <em class="est" title="Dato estimado · fuente: ${esc(nfI.fuente || '')} · ${esc(nfI.por || '')}">~ estimado</em>` : ` <em class="nu" title="${esc(nfI.nota || '')} · ${esc(nfI.por || '')}">no ubicado</em>`) : '';
    return `${oblig ? ` <em class="req" title="${esc(oblig.por)}">obligatorio</em>` : ''}${tag}${btn}`;
  }
  // actualiza los rótulos de la ficha sin redibujarla (así no se cierran las secciones abiertas)
  function refrescarRotulos(id) {
    const o = getOp(id); if (!o) return;
    $$(`#view [data-fk][data-op="${id}"]`).forEach(inp => { const lb = inp.closest('label.f'), sp = lb && lb.querySelector(':scope > span[data-lbl]'); if (!sp) return;
      const pdf = sp.querySelector('em.pdf'); sp.innerHTML = esc(sp.dataset.lbl) + rotuloExtras(o, { k: sp.dataset.lk, t: sp.dataset.lt }) + (pdf ? ' ' + pdf.outerHTML : '');
      if (!lb.classList.contains('mk')) lb.classList.toggle('falta', !!faltantes(o).out.find(x => x.k === sp.dataset.lk)); });
  }
  // separa los campos de una etapa en los que se ven siempre y los de "Más datos (opcional)"
  function camposFicha(o, key, d, mark) {
    const todos = FIELDS[key], esc0 = CRM.ESENCIAL[key], lleno = (f) => o[f.k] !== undefined && o[f.k] !== null && o[f.k] !== '';
    const forzados = new Set(faltantes(o, d).out.map(x => x.k));
    ((d && d.check && d.check[key]) || []).forEach(c => { Object.keys(c.set || {}).forEach(k => forzados.add(k)); if (c.choose) forzados.add(c.choose.k); });
    const vis = esc0 ? todos.filter(f => esc0.includes(f.k) || forzados.has(f.k)) : todos, oc = todos.filter(f => !vis.includes(f));
    const pend = vis.filter(f => !lleno(f) || faltantes(o, d).out.some(x => x.k === f.k)), hecho = vis.filter(f => !pend.includes(f));
    const grid = (L) => `<div class="f-grid">${L.map(f => fieldInput(o, f, mark)).join('')}</div>`;
    const ocConDatos = oc.filter(lleno).length;
    return `${pend.length ? `<p class="small" style="margin:2px 0 8px"><b>Falta llenar: ${pend.length}</b> <span class="muted">· solo se muestra lo pendiente</span></p>${grid(pend)}` : '<div class="guia ok"><b>No falta ningún dato en esta etapa.</b> Lo ya registrado está abajo por si necesitas corregirlo.</div>'}
      ${hecho.length ? `<details class="fe-mas fe-ok"><summary>Ya registrado <span class="muted small">· ${hecho.length} ${hecho.length === 1 ? 'dato' : 'datos'}, toca para ver o corregir</span></summary><div style="margin-top:8px">${grid(hecho)}</div></details>` : ''}
      ${oc.length ? `<details class="fe-mas"><summary>➕ Más datos (opcional) <span class="muted small">· ${oc.length} campos${ocConDatos ? `, ${ocConDatos} con datos` : ''}</span></summary><p class="small muted" style="margin:6px 0 8px">Datos de apoyo que casi no se usan o que ya se editan en otro lado (recorrido de la cláusula, pestaña Notaría y Kardex, panel de bien futuro). No hace falta llenarlos para avanzar.</p>${grid(oc)}</details>` : ''}`;
  }
  function fieldInput(op, f, mark) {
    const v = op[f.k] ?? '', base = `data-fk="${f.k}" data-op="${op.id}" autocomplete="off"`; // sin autocompletar: evita que el navegador ofrezca guardar "pasaporte" o direcciones
    mark = mark === 'siempre' || (mark && op.evolta && f.k !== 'observaciones'); // con estado de cuenta cargado: resalta lo que falta y lo que vino del PDF
    let inp;
    if (f.t === 'select') inp = `<select ${base}><option value=""></option>${[...new Set([...f.o, ...(v && !f.o.includes(v) ? [v] : [])])].map(x => `<option ${String(v) === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
    else if (f.t === 'owner') { const key = Object.keys(STAGE).find(s => STAGE[s].ownerKey === f.k); const names = [...new Set([...S.users.filter(u => u.stage === key).map(u => u.name), ...(v ? [v] : [])])]; inp = `<select ${base}><option value="">Sin asignar</option>${names.map(x => `<option ${v === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`; }
    else if (f.t === 'textarea') inp = `<textarea rows="2" ${base}>${esc(v)}</textarea>`;
    else inp = `<input type="${f.t === 'number' ? 'number' : f.t === 'date' ? 'date' : 'text'}" ${f.t === 'number' ? 'step="any"' : ''} ${f.list ? `list="dl-${listaDe(op, f)}"` : ''} value="${esc(v)}" ${f.k === 'empresa' && !v && empresaDe(op) ? `placeholder="${esc(empresaDe(op))} (del proyecto)"` : ''} ${base}>`;
    const fromPdf = mark && op.evolta && (op.evolta.campos || []).includes(f.k);
    const oblig = faltantes(op).out.find(x => x.k === f.k);
    return `<label class="f ${f.w === 2 ? 'w2' : ''} ${mark ? 'mk' : ''} ${(mark && v === '') || oblig ? 'falta' : ''}"><span data-lbl="${esc(f.l)}" data-lk="${f.k}" data-lt="${f.t}">${f.l}${rotuloExtras(op, f)}${fromPdf ? ' <em class="pdf" title="Dato tomado del estado de cuenta de Evolta">PDF</em>' : ''}</span>${inp}</label>`;
  }
  function kvFor(key, o, d) {
    const kv = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
    if (key === 'cob') return kv('Inicial recibido', money(d.cobRecibido)) + kv('Días de atención', d.cobDiasAt ?? '—') + kv('Plazo objetivo', S.params.plazo + ' días');
    if (key === 'con') return kv('Estado de atención', d.conEstado) + kv('Estado de firma', d.conFirma) + kv('Días desde validación', d.conDias ?? '—') + kv('Cumplimiento', cumpBadge(d.conCump));
    if (key === 'fin') return kv('Semáforo carta fianza', semBadge(d.semCF)) + kv('Límite carta fianza', o.fin_fSolicitud ? fdate(iso(CRM.addDays(pd(o.fin_fSolicitud), S.params.slaCF))) : '—');
    if (key === 'for') return kv('Semáforo minuta lev.', semBadge(d.semMin)) + kv('Semáforo notarial', d.espera ? '<span class="badge bf">Detenido</span>' : semBadge(d.semNot)) + kv('Límite notarial', d.espera ? 'En espera' : d.notIni ? fdate(iso(CRM.addDays(pd(d.notIni), S.params.slaNot))) : '—');
    return '';
  }
  // quién puede marcar pasos a mano ve "Marcar ✓ / Deshacer"; el resto ve el dato que debe completar
  const stepLabel = (c) => c.tab ? (c.done ? 'Volver a validar' : 'Pegar captura') : can('a_pasos') ? (c.done ? 'Deshacer' : (c.set || c.choose) ? 'Marcar ✓' : 'Completar') : (c.done ? '' : c.choose ? 'Elegir' : 'Completar dato');
  const checkHtml = (key, d, o) => { const guia = d.state && d.state[key] !== 'porllegar', its = d.check[key].map((c, i) => ({ c, i })), vis = guia ? its.filter(x => x.c.done) : its;
    const ul = `<ul class="chk">${vis.map(({ c, i }) => `<li class="tap ${c.done ? 'ok' : ''}" data-act="step" data-op="${o.id}" data-s="${key}" data-i="${i}" role="button" tabindex="0"><span class="tk">${c.done ? '✓' : ''}</span><span class="cl">${esc(c.label)}</span>${c.espera ? '<span class="bf-tag">En espera · bien futuro</span>' : ''}<em>${stepLabel(c)}</em></li>`).join('')}</ul>`;
    return (guia ? (vis.length ? `<details class="fe" style="margin:6px 0"><summary>Pasos ya hechos (${vis.length})</summary>${ul}</details>` : '') : ul) + `<details class="fe" style="margin:6px 0"><summary>Estado de la etapa (atención, firmas, plazos)</summary><div class="kv">${kvFor(key, o, d)}</div></details>`; };
  const stageHead = (key, d, o) => `${key === 'fin' && o && o.fin_tipo === 'No aplica' ? '<span class="badge plain gris">No aplica · no requiere carta fianza ni minuta</span>' : stateChip(d.state[key])}<span class="small muted">Responsable: <b style="color:var(--ink)">${respCell(d.owner[key])}</b></span>${bar(d.progress[key])}`;
  const headHtml = (o, d) => `<div class="t"><h1>${esc(o.cliente)}</h1>${d.etapa === 'cerrado' ? '<span class="badge verde">Cerrado</span>' : sbadge(d.etapa)}${alertBadge(d.alerta)}</div>
    <div class="meta"><span><b>ID</b>${o.id}${o.idProforma ? ` · <a href="https://v4.evolta.pe/Comercial/Proforma/DetalleProforma?idProforma=${encodeURIComponent(o.idProforma)}" target="_blank" rel="noopener" title="Abrir la ficha de este cliente en Evolta">Abrir en Evolta</a>` : ''}</span><span><b>DNI</b>${esc(o.dni || '—')}</span><span><b>Proyecto</b>${esc(o.proyecto || '—')} ${esc(o.unidad || '')}</span><span><b>Vendedor</b>${esc(o.vendedor || '—')}</span><span><b>Banco</b>${esc(o.banco || '—')}</span><span><b>Precio</b>${money(o.precio)}</span><span><b>Financia banco</b>${money(o.montoBanco)}</span><span><b>Días en proceso</b>${d.diasTotal ?? '—'}</span></div>
    <div class="next" ${d.etapa !== 'cerrado' ? `style="--sc:${colVar(d.etapa)}"` : ''}><div><span class="nx-l">Qué sigue</span><b>${esc(d.siguiente)}</b></div><div><span class="nx-l">Responsable</span><b>${respCell(d.responsable)}</b></div>${d.cuello !== 'N/A' ? `<div><span class="nx-l">Se traba en</span><b>${esc(CUELLO_LABEL[d.cuello] || d.cuello)}</b></div>` : ''}${d.etapa !== 'cerrado' ? `<a class="btn pri sm" data-act="gostage" data-s="${d.etapa}" href="#/cliente/${o.id}">Ir a la etapa ›</a>` : ''}</div>`;
  const stepperHtml = (o, d) => STAGES.map(s => { const st = d.state[s.key]; return `<a class="step ${st}" style="--sc:${colVar(s.key)}" data-act="gostage" data-s="${s.key}" href="#/cliente/${o.id}"><span class="si">${st === 'culminada' ? '✓' : st === 'espera' ? 'II' : s.n}</span><div><div class="b">${s.name}</div><div class="c">${s.key === 'fin' && o.fin_tipo === 'No aplica' ? 'No aplica' : st === 'culminada' ? 'Listo' : st === 'actual' ? 'Aquí ahora' : st === 'espera' ? 'En espera · bien futuro' : 'Falta llegar'}</div><div class="a">${esc(d.owner[s.key])}</div></div></a>`; }).join('');

  function timelineItems(o) {
    const items = [];
    milestones(o).forEach(m => items.push({ ts: pd(m.date).getTime() + 12 * 3600000, kind: 'hito', stage: m.stage, head: 'Hito', txt: m.label, day: true }));
    S.seguimientos.filter(s => s.opId === o.id).forEach(s => items.push({ ts: s.ts, kind: 'seg', stage: s.etapa, head: `${s.tipo} · ${s.usuario}`, txt: s.nota, extra: [s.proxima ? `Próxima acción: ${s.proxima}` : '', s.fCompromiso ? `Compromiso: ${fdate(s.fCompromiso)}${s.resuelto ? ' (cumplido)' : ''}` : ''].filter(Boolean).join(' · ') }));
    S.log.filter(l => l.opId === o.id).forEach(l => items.push({ ts: l.ts, kind: 'log', stage: l.etapa, head: `Cambio · ${l.usuario}`, txt: `${FIELD_LABEL[l.campo] || l.campo}: ${fmtVal(l.campo, l.antes)} → ${fmtVal(l.campo, l.despues)}` }));
    return items.sort((a, b) => b.ts - a.ts);
  }
  function timelineHtml(o) {
    const items = timelineItems(o).filter(i => ui.tl === 'todo' || (ui.tl === 'seg' && i.kind === 'seg') || (ui.tl === 'log' && i.kind === 'log') || (ui.tl === 'hito' && i.kind === 'hito'));
    const chip = (v, l) => `<button class="chipb ${ui.tl === v ? 'on' : ''}" data-act="tlf" data-val="${v}" data-op="${o.id}">${l}</button>`;
    return `<div class="chips" style="margin-bottom:12px">${chip('todo', 'Todo')}${chip('seg', 'Seguimientos')}${chip('log', 'Cambios')}${chip('hito', 'Hitos')}</div>
    ${o.observaciones ? `<div class="small" style="background:var(--amar-bg);color:var(--amar);padding:8px 10px;border-radius:8px;margin-bottom:12px"><b>Observación del Excel:</b> ${esc(o.observaciones)}</div>` : ''}
    ${items.length ? `<ul class="tl">${items.slice(0, 80).map(i => `<li class="${i.kind}" style="--sc:${STAGE[i.stage] ? colVar(i.stage) : 'var(--muted)'}"><div class="w">${i.day ? fdate(iso(new Date(i.ts))) : new Date(i.ts).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })} · ${esc(i.head)}${STAGE[i.stage] ? ' · ' + STAGE[i.stage].name : ''}</div><div class="tx">${esc(i.txt)}</div>${i.extra ? `<div class="small muted">${esc(i.extra)}</div>` : ''}</li>`).join('')}</ul>` : '<div class="empty">Sin registros.</div>'}`;
  }

  /* ---- Estado de cuenta del CRM Evolta (PDF) ---- */
  const EV_GLOSARIO = [['Cuota inicial', 'Parte del precio que el cliente paga directo a la inmobiliaria. Puede estar dividida en varias cuotas.'],
    ['Saldo a financiar', 'Lo que paga el banco con el crédito hipotecario. Se cobra con el desembolso.'],
    ['Bono (MiVivienda / BBP / Techo Propio)', 'Aporte del Estado que se descuenta del precio.'],
    ['Fecha programada', 'Fecha acordada para el pago. En el saldo a financiar es la fecha referencial del desembolso.'],
    ['Cancelado / Pendiente', 'Cancelado = ya se pagó. Pendiente = falta pagar. Si la fecha programada ya pasó, se muestra como vencido.'],
    ['Pagado / Por pagar', 'Suma de lo que el cliente ya pagó y lo que todavía falta (incluye lo que pagará el banco).']];
  function evoltaHtml(o) {
    const head = `<div class="ev-bar"><button class="btn sm" data-act="evolta" data-op="${o.id}">${o.evolta ? 'Actualizar con un PDF nuevo' : 'Cargar estado de cuenta (PDF Evolta)'}</button></div>`;
    const e = o.evolta; if (!e) return head;
    const T = iso(today());
    const est = (c) => /CANCELAD/.test(c.estado) ? '<span class="badge verde">Cancelado</span>' : c.fProg && c.fProg < T ? '<span class="badge rojo">Vencido</span>' : `<span class="badge amar">${esc(c.estado ? c.estado[0] + c.estado.slice(1).toLowerCase() : 'Pendiente')}</span>`;
    const kv = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
    // el cronograma es una foto de Evolta: si lo registrado a mano ya no coincide, se pide bajar el PDF actualizado
    const ini = (e.cronograma || []).filter(c => /inicial/i.test(c.concepto)), pdfFalta = ini.filter(c => !/CANCELAD/.test(c.estado)).reduce((t, c) => t + c.monto, 0);
    const crmFalta = num(o.cob_porRecibir), difiere = ini.length && crmFalta != null && crmFalta !== pdfFalta;
    const aviso = difiere ? `<div class="ev-falta" style="margin-top:10px">En el CRM figura <b>inicial por recibir ${money(crmFalta)}</b>, pero este estado de cuenta (del ${fdate(e.consulta) || '—'}) dice <b>${money(pdfFalta)}</b>. Verifica el pago en Evolta, descarga el PDF actualizado y cárgalo con el botón de arriba.</div>` : '';
    return `<div class="ev">${head}<div class="ev-h"><b>Estado de cuenta Evolta</b><span class="small muted">foto del ${fdate(e.consulta) || '—'} · cargado por ${esc(e.por || '—')} · no cambia al editar a mano</span></div>${aviso}
      <div class="kv">${kv('Forma de pago', esc([e.modalidad, e.entidad].filter(Boolean).join(' / ') || '—'))}${(e.formaPago || []).map(x => kv(esc(x.motivo), `${money(x.monto)} <span class="muted small">${esc(x.pct)}</span>`)).join('')}${kv('Pagado', money(e.pagado))}${kv('Por pagar', money(e.porPagar))}</div>
      <div class="ev-tw"><table class="ev-t"><thead><tr><th>Cronograma</th><th>Monto</th><th>Programada</th><th>Pagada</th><th>Estado</th></tr></thead><tbody>${(e.cronograma || []).map(c => `<tr><td>${esc(c.concepto)}</td><td>${money(c.monto)}</td><td>${fdate(c.fProg) || '—'}</td><td>${fdate(c.fPago) || '—'}</td><td>${est(c)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin cronograma</td></tr>'}</tbody></table></div>
      ${(e.pagos || []).length ? `<div class="ev-tw"><table class="ev-t"><thead><tr><th>Pagos registrados</th><th>Monto</th><th>Forma</th><th>N° operación</th><th>Entidad</th></tr></thead><tbody>${e.pagos.map(p => `<tr><td>${fdate(p.fecha)}</td><td>${money(p.monto)}</td><td>${esc(p.forma)}</td><td>${esc(p.operacion)}</td><td>${esc(p.entidad)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <details class="info"><summary>¿Qué significa cada concepto?</summary><dl class="ev-g">${EV_GLOSARIO.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl></details></div>`;
  }
  /* ---- Modelo de productividad: una sola definición para todo el CRM ----
     EFICACIA      = de lo que ya debía estar terminado, cuánto se terminó → cerrados ÷ (cerrados + abiertos fuera de plazo)
     EFICIENCIA    = tiempo previsto ÷ tiempo real de cada caso cerrado (máximo 100 %), promediado
     PRODUCTIVIDAD = eficacia × eficiencia
     Definiciones de ISO 9000:2015; fórmula de productividad de H. Gutiérrez Pulido; plazos y semáforo al estilo de los SLA de los CRM líderes. */
  function prodDe(L) {
    const cer = L.filter(x => x.cerrado), ven = L.filter(x => !x.cerrado && x.vencido);
    const ef = cer.length + ven.length ? cer.length * 100 / (cer.length + ven.length) : null;
    const M = cer.filter(x => x.meta != null && x.meta !== '' && x.dias != null);
    const ei = M.length ? M.reduce((t, x) => t + Math.min(1, x.dias > 0 ? Number(x.meta) / x.dias : 1), 0) * 100 / M.length : null;
    const r = (v) => v == null ? null : Math.round(v);
    return { eficacia: r(ef), eficiencia: r(ei), productividad: ef != null && ei != null ? r(ef * ei / 100) : null, cerrados: cer.length, vencidos: ven.length, medibles: M.length };
  }
  const metaProd = () => Math.round((+S.params.metaEficacia || 0) * (+S.params.metaEficiencia || 0) / 100);
  const prodColor = (v, meta) => v >= meta ? 'verde' : v >= meta * 0.75 ? 'amar' : 'rojo';
  const prodBadge = (v, meta) => v == null || v === '' ? '<span class="muted">—</span>' : `<span class="badge ${prodColor(v, meta)}">${Math.round(v)}%</span>`;
  const PROD_DEF = [
    { k: 'Eficacia', q: '¿Se terminó lo que tocaba?', f: 'Casos cerrados ÷ (casos cerrados + casos abiertos que ya pasaron su plazo)', ej: 'De 10 casos que ya debían estar listos, 8 están cerrados → 80 %', meta: 'metaEficacia' },
    { k: 'Eficiencia', q: '¿Con cuánto tiempo?', f: 'Plazo previsto ÷ días reales de cada caso cerrado (si se hizo antes del plazo cuenta 100 %), promediado', ej: 'Plazo 10 días y tomó 12 → 83 %. Tomó 8 → 100 %', meta: 'metaEficiencia' },
    { k: 'Productividad', q: '¿Cuánto rinde el trabajo?', f: 'Eficacia × Eficiencia', ej: '80 % × 83 % = 66 %', meta: '' }];
  const PROD_REF = [
    ['ISO 9000:2015 (vocabulario de gestión de la calidad)', 'Eficacia: grado en que se logran los resultados planificados. Eficiencia: relación entre el resultado alcanzado y los recursos utilizados (aquí, el tiempo).'],
    ['Humberto Gutiérrez Pulido, "Calidad y productividad" (México)', 'Texto de referencia en Latinoamérica: productividad = eficiencia × eficacia.'],
    ['Salesforce Service Cloud (derechos e hitos)', 'Cada etapa tiene un plazo (hito) y avisa antes y después de incumplirlo: igual que las metas por tramo y los avisos de "por vencer".'],
    ['Microsoft Dynamics 365 Customer Service (SLA)', 'Clasifica cada caso como en curso, cerca de incumplir, cumplido o incumplido: es nuestro semáforo verde, amarillo y rojo.'],
    ['HubSpot y Zoho (tickets y Blueprint)', 'Miden el tiempo hasta el cierre por responsable y por etapa del proceso, y permiten contar solo el horario laboral: así se calcula cada tramo, en días hábiles.']];
  function prodExplicaHtml(abierto) {
    const P = S.params;
    return `<details class="card tp-card prod-exp" ${abierto ? 'open' : ''}><summary class="card-h"><h2>Cómo medimos la productividad</h2><span class="small muted">Eficacia × Eficiencia = Productividad · metas ${P.metaEficacia} % × ${P.metaEficiencia} % = ${metaProd()} %</span></summary><div class="card-b">
      <div class="prod-f">${PROD_DEF.map((d, i) => `${i === 1 ? '<b class="op">×</b>' : i === 2 ? '<b class="op">=</b>' : ''}<div class="pf"><b>${d.k}</b><em>${d.q}</em><span>${d.f}</span><small>Ej.: ${d.ej}</small><small class="m">Meta: ${d.meta ? P[d.meta] : metaProd()} %</small></div>`).join('')}</div>
      <p class="small" style="margin:10px 0 4px"><b>Semáforo:</b> <span class="badge verde">verde</span> cumple la meta · <span class="badge amar">amarillo</span> le falta poco (75 % de la meta o más) · <span class="badge rojo">rojo</span> está lejos de la meta. Las metas de eficacia y eficiencia se cambian en Configurar.</p>
      <p class="small muted" style="margin:10px 0 4px"><b>Referencias</b></p><ul class="small prod-ref">${PROD_REF.map(([a, b]) => `<li><b>${a}:</b> ${b}</li>`).join('')}</ul></div></details>`;
  }

  /* ---- Tiempos y efectividad: cuánto tarda cada tramo (banco, notaría, abogado, equipo interno),
     contra una meta, en días hábiles y descontando lo que se esperó al cliente. Con Excel e informe PDF. ---- */
  const TRAMOS = {
    clc: { ini: 'con_clEnvComercial', fin: 'con_clDevComercial', meta: 'metaClCom', l: 'Comercial: firma de la cláusula por el cliente', c: 'Ejecutivo de ventas', quien: o => [o.vendedor] },
    clb: { ini: 'con_clEnvBanco', fin: 'fin_fDesembolso', meta: 'metaClBan', l: 'Banco: cláusula → desembolso', c: 'Banco', quien: o => [o.banco] },
    dnot: { ini: 'fin_fDesembolso', fin: 'con_fIngresoNotariaDesemb', meta: 'metaDnot', l: 'Desembolso → file en notaría', c: 'Notaría', quien: o => [o.con_notaria] },
    cob: { ini: 'cob_fInicio', fin: 'cob_fCulm', meta: 'metaCob', l: 'Cobranza de la inicial', c: 'Asistente de cobranza', quien: o => [o.cob_asistente] },
    val: { ini: 'con_fAsignacion', fin: 'con_fValidacion', meta: 'metaVal', l: 'Validación legal (interno)', c: 'Asistente legal', quien: o => [o.con_asistente] },
    ban: { ini: 'fRecibeBanco', fin: 'con_fLlegaNotaria', meta: 'metaBan', l: 'Banco → notaría', c: 'Ejecutivo de banco', pausa: 'con_banPausa', obs: 'con_banObs', quien: o => [o.banco, o.ejecBanco] },
    not: { ini: 'con_fLlegaNotaria', fin: 'con_fFirmaCliente', meta: 'metaNot', l: 'Notaría → firma del cliente', c: 'Notaría', pausa: 'con_notPausa', obs: 'con_notObs', quien: o => [o.con_notaria] },
    abo: { ini: 'con_fAsignaAbogado', fin: 'con_fFirmaCliente', meta: 'metaAbo', l: 'Abogado → firma del cliente', c: 'Abogado de notaría', pausa: 'con_notPausa', obs: 'con_notObs', quien: o => [o.con_notaria, o.con_abogado] },
    rl: { ini: 'con_fFirmaCliente', fin: 'con_fFirmaRL', meta: 'metaRl', l: 'Firma cliente → firma representante legal (interno)', c: 'Empresa', quien: o => [empresaDe(o)] },
    des: { ini: 'con_fFirmaRL', fin: 'fin_fDesembolso', meta: 'metaDes', l: 'Firma representante legal → desembolso', c: 'Banco', quien: o => [o.banco] } };
  const TP_FECHAS = [...new Set(Object.values(TRAMOS).flatMap(t => [t.ini, t.fin]))];
  // feriados nacionales del Perú (fijos + Jueves y Viernes Santo) y los que agregue la administración
  const feriadosCache = {};
  function feriados(y) {
    const key = y + '|' + (S.params.feriadosExtra || ''); if (feriadosCache[key]) return feriadosCache[key];
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    const pascua = new Date(y, mes - 1, dia), set = new Set(['01-01', '05-01', '06-07', '06-29', '07-23', '07-28', '07-29', '08-06', '08-30', '10-08', '11-01', '12-08', '12-09', '12-25'].map(x => y + '-' + x));
    [-3, -2].forEach(n => set.add(iso(CRM.addDays(pascua, n))));
    String(S.params.feriadosExtra || '').split(/[\s,;]+/).forEach(x => { const t = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(x) || /^(\d{4})-(\d{2})-(\d{2})$/.exec(x); if (!t) return; set.add(t[1].length === 4 ? `${t[1]}-${t[2]}-${t[3]}` : `${t[3]}-${t[2].padStart(2, '0')}-${t[1].padStart(2, '0')}`); });
    return (feriadosCache[key] = set);
  }
  // días entre dos fechas: hábiles (lunes a viernes sin feriados) o calendario, según Configurar
  function diasEntre(a, b) {
    if (b <= a) return 0; if (!+S.params.diasHabiles) return diff(b, a);
    let n = 0; for (let d = CRM.addDays(a, 1); d <= b; d = CRM.addDays(d, 1)) { const w = d.getDay(); if (w && w !== 6 && !feriados(d.getFullYear()).has(iso(d))) n++; }
    return n;
  }
  const unidadDias = () => +S.params.diasHabiles ? 'días hábiles' : 'días';
  // un tramo de un cliente: días netos (descontada la espera del cliente), meta y semáforo
  function tramo(o, k) {
    const t = TRAMOS[k], a = pd(o[t.ini]), b = pd(o[t.fin]), meta = +S.params[t.meta] || null;
    if (!a || (b && b < a)) return { dias: null, enCurso: false }; // sin inicio o con fechas al revés: no se mide (sale en "Fechas a revisar")
    const bruto = diasEntre(a, b || today()), pausa = t.pausa ? Math.max(0, Number(o[t.pausa]) || 0) : 0, dias = Math.max(0, bruto - pausa), enCurso = !b;
    const sem = !meta ? '' : dias > meta ? 'rojo' : enCurso && dias >= meta * 0.8 ? 'amarillo' : 'verde';
    return { dias, bruto, pausa, enCurso, meta, sem, ini: o[t.ini], fin: o[t.fin] || '', obs: t.obs ? Number(o[t.obs]) || 0 : null };
  }
  const mediana = (L) => { if (!L.length) return null; const s = [...L].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
  const promedio = (L) => L.length ? Math.round(L.reduce((t, x) => t + x, 0) / L.length) : null;
  const pct = (a, b) => b ? Math.round(a * 100 / b) : null;
  const MIN_CASOS = 3; // con menos casos terminados, la comparación no es confiable
  // filtros de la pantalla (y del informe)
  const tpF = () => (ui.tp = ui.tp || { desde: '', hasta: '', banco: '', fin: '', foco: '' });
  function tpBase() {
    const F = tpF();
    return rows(true).map(r => r.o).filter(o => (!F.banco || o.banco === F.banco) && (!F.fin || (F.fin === 'bono' ? Number(o.bono) > 0 : !(Number(o.bono) > 0)))
      && (!F.foco || (F.foco.startsWith('b:') ? o.banco === F.foco.slice(2) : F.foco.startsWith('n:') ? o.con_notaria === F.foco.slice(2) : true)));
  }
  // casos de un tramo: los terminados cuentan si terminaron dentro del período; los abiertos se muestran siempre
  function tpCasos(k, base) {
    const F = tpF();
    return (base || tpBase()).map(o => ({ o, t: tramo(o, k) })).filter(x => x.t.dias != null && (x.t.enCurso || ((!F.desde || x.t.fin.slice(0, 7) >= F.desde) && (!F.hasta || x.t.fin.slice(0, 7) <= F.hasta))));
  }
  function tpStats(L) {
    const h = L.filter(x => !x.t.enCurso), d = h.map(x => x.t.dias), c = L.filter(x => x.t.enCurso), meta = L.length ? L[0].t.meta : null;
    const conObs = h.filter(x => x.t.obs != null);
    return { n: L.length, hechos: h.length, mediana: mediana(d), promedio: promedio(d), min: d.length ? Math.min(...d) : null, max: d.length ? Math.max(...d) : null,
      enMeta: pct(h.filter(x => x.t.sem === 'verde').length, h.length), curso: c.length, vencidos: c.filter(x => x.t.sem === 'rojo').length, porVencer: c.filter(x => x.t.sem === 'amarillo').length,
      viejo: c.length ? Math.max(...c.map(x => x.t.dias)) : null, obsProm: conObs.length ? Math.round(conObs.reduce((t, x) => t + x.t.obs, 0) * 10 / conObs.length) / 10 : null,
      sinObs: conObs.length ? pct(conObs.filter(x => !x.t.obs).length, conObs.length) : null, meta, pocos: h.length < MIN_CASOS,
      ...prodDe(L.map(x => ({ cerrado: !x.t.enCurso, dias: x.t.dias, meta: x.t.meta, vencido: x.t.sem === 'rojo' }))) };
  }
  function tpGrupos(k, base) {
    const m = new Map(); tpCasos(k, base).forEach(x => { const ks = TRAMOS[k].quien(x.o).map(v => v || ''); const id = ks.join('|'); if (!m.has(id)) m.set(id, { ks, L: [] }); m.get(id).L.push(x); });
    return [...m.values()].map(g => ({ ...g, s: tpStats(g.L) })).sort((a, b) => (b.s.mediana ?? -1) - (a.s.mediana ?? -1));
  }
  // fechas que no cuadran: futuras, fin antes que inicio, o más espera que días del tramo
  function tpProblemas(base) {
    const hoy = iso(today()), out = [];
    (base || tpBase()).forEach(o => {
      TP_FECHAS.forEach(f => { if (o[f] && String(o[f]).slice(0, 10) > hoy) out.push({ o, txt: `${CRM.FIELD_LABEL[f] || f}: fecha futura (${fdate(o[f])})` }); });
      Object.entries(TRAMOS).forEach(([k, t]) => { const a = o[t.ini], b = o[t.fin];
        if (a && b && b < a) out.push({ o, txt: `${t.l}: el fin (${fdate(b)}) es anterior al inicio (${fdate(a)})` });
        if (t.pausa && Number(o[t.pausa]) > 0) { const x = tramo(o, k); if (x.dias != null && Number(o[t.pausa]) > x.bruto) out.push({ o, txt: `${t.l}: la espera del cliente (${o[t.pausa]}) es mayor que los días del tramo (${x.bruto})` }); } });
    });
    return out;
  }
  // cartas de aprobación del banco que vencen en 15 días o menos (o ya vencieron) y el cliente aún no tiene desembolso
  function cartasPorVencer(base) {
    const hoy = today(), lim = iso(CRM.addDays(hoy, 15));
    return (base || rows().map(r => r.o)).filter(o => o.cob_vencCarta && !o.fin_fDesembolso && o.cob_vencCarta <= lim).map(o => ({ o, dias: diff(pd(o.cob_vencCarta), hoy) })).sort((a, b) => a.dias - b.dias);
  }
  const compKey = (p) => { const n = String(p.operacion || '').replace(/\D/g, ''); return n.length >= 4 ? n + '|' + Math.round((Number(p.monto) || 0) * 100) : ''; };
  // el mismo N° de operación y monto en dos clientes (o dos veces en el mismo): posible comprobante duplicado
  function comprobantesRepetidos() {
    const m = new Map();
    S.ops.forEach(o => ((o.evolta || {}).pagos || []).forEach(p => { const k = compKey(p); if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push({ o, p }); }));
    return [...m.values()].filter(L => L.length > 1);
  }
  function tpFaltan(base) {
    const B = base || tpBase();
    return [[B.filter(o => o.ejecBanco && !o.fRecibeBanco).length, 'tiene', 'tienen', 'ejecutivo de banco pero no la fecha en que recibió el caso'],
      [B.filter(o => o.con_notaria && !o.con_fLlegaNotaria).length, 'tiene', 'tienen', 'notaría pero no la fecha en que llegó a notaría'],
      [B.filter(o => o.con_abogado && !o.con_fAsignaAbogado).length, 'tiene', 'tienen', 'abogado pero no la fecha de asignación'],
      [B.filter(o => o.fRecibeBanco && !o.ejecBanco).length, 'tiene', 'tienen', 'fecha del banco pero no el nombre del ejecutivo']].filter(x => x[0])
      .map(([n, v1, vn, t]) => `${n} ${n === 1 ? 'cliente ' + v1 : 'clientes ' + vn} ${t}`);
  }
  // motivos de demora: en qué casos se registró y cuántos se pasaron de la meta
  function tpMotivos(base) {
    const m = {}; (base || tpBase()).forEach(o => { if (!o.con_motivoDemora) return; const r = m[o.con_motivoDemora] = m[o.con_motivoDemora] || { n: 0, fuera: 0 }; r.n++;
      if (['ban', 'not', 'abo'].some(k => tramo(o, k).sem === 'rojo')) r.fuera++; });
    const tot = Object.values(m).reduce((t, r) => t + r.n, 0); let acum = 0;
    return Object.entries(m).sort((a, b) => b[1].n - a[1].n).map(([motivo, r]) => { acum += r.n; return { motivo, ...r, pct: pct(r.n, tot), acum: pct(acum, tot) }; });
  }
  // tendencia: mediana y % en meta de los tramos terminados en cada uno de los últimos 6 meses
  function tpTendencia(base) {
    const meses = []; for (let i = 5; i >= 0; i--) { const d = new Date(today().getFullYear(), today().getMonth() - i, 1); meses.push(iso(d).slice(0, 7)); }
    const B = base || tpBase();
    return { meses, filas: Object.keys(TRAMOS).map(k => ({ k, l: TRAMOS[k].l, cel: meses.map(mm => { const L = B.map(o => tramo(o, k)).filter(t => t.dias != null && !t.enCurso && t.fin.slice(0, 7) === mm); return { n: L.length, med: mediana(L.map(t => t.dias)), ok: pct(L.filter(t => t.sem === 'verde').length, L.length) }; }) })) };
  }
  const semDot = (s) => s ? `<span class="tp-sem ${s}" title="${s === 'verde' ? 'Dentro de la meta' : s === 'amarillo' ? 'Cerca de vencer la meta' : 'Fuera de la meta'}"></span>` : '';
  const pctBadge = (p) => p == null ? '<span class="muted">—</span>' : `<span class="badge ${p >= 80 ? 'verde' : p >= 60 ? 'amar' : 'rojo'}">${p}%</span>`;
  function vTiempos() {
    const F = tpF(), base = tpBase(), U = unidadDias();
    const dd = (n) => n == null ? '<span class="muted">—</span>' : `<b>${n}</b>`;
    const sinDato = (x) => x ? esc(x) : '<span class="muted">(sin registrar)</span>';
    const colsDe = (heads, conObs) => [...heads.map((h, i) => ({ h, s: g => g.ks[i] || '', f: g => sinDato(g.ks[i]) + (i === heads.length - 1 && g.s.pocos ? ' <span class="badge plain gris" title="Menos de ' + MIN_CASOS + ' casos terminados: compáralo con cuidado">pocos casos</span>' : '') })),
      { h: 'Casos', cls: 'r', s: g => g.s.n, f: g => g.s.n },
      { h: 'Mediana (días)', cls: 'r', s: g => g.s.mediana ?? -1, f: g => dd(g.s.mediana) },
      { h: 'Eficacia', cls: 'r', s: g => g.s.eficacia ?? -1, f: g => prodBadge(g.s.eficacia, +S.params.metaEficacia) },
      { h: 'Eficiencia', cls: 'r', s: g => g.s.eficiencia ?? -1, f: g => prodBadge(g.s.eficiencia, +S.params.metaEficiencia) },
      { h: '<b>Productividad</b>', cls: 'r', s: g => g.s.productividad ?? -1, f: g => prodBadge(g.s.productividad, metaProd()) },
      ...(conObs ? [{ h: 'Sin obs.', cls: 'r', s: g => g.s.sinObs ?? -1, f: g => `<span title="${g.s.obsProm != null ? g.s.obsProm + ' observaciones por caso en promedio' : ''}">${pctBadge(g.s.sinObs)}</span>` }] : []),
      { h: 'En curso', cls: 'r', s: g => g.s.curso, f: g => g.s.curso ? `${g.s.curso}${g.s.vencidos ? ` <span class="badge rojo">${g.s.vencidos} vencido${g.s.vencidos > 1 ? 's' : ''}</span>` : ''}${g.s.porVencer ? ` <span class="badge amar">${g.s.porVencer} por vencer</span>` : ''}` : '<span class="muted">0</span>' }];
    const card = (t, sub, body, extra) => `<div class="card tp-card"><div class="card-h"><h2>${t}</h2><span class="small muted">${sub}</span>${extra || ''}</div>${body}</div>`;
    const tabla = (id, k, heads, conObs, vacio) => `<div class="ops-tw">${tbl(id, colsDe(heads, conObs), tpGrupos(k, base), vacio)}</div>`;
    const kpi = (k) => { const s = tpStats(tpCasos(k, base));
      if (!s.n) return `<div class="kpi"><div class="small muted">${TRAMOS[k].l}</div><div class="n muted" style="font-size:17px">Sin datos todavía</div><div class="small muted">Falta registrar en la ficha: <b>${esc(CRM.FIELD_LABEL[TRAMOS[k].ini] || TRAMOS[k].ini)}</b></div></div>`;
      if (s.productividad == null) return `<div class="kpi"><div class="small muted">${TRAMOS[k].l}</div><div class="n" style="font-size:17px">${s.curso} en curso</div><div class="small muted">Aún sin casos terminados para calcular la productividad${s.vencidos ? ` · <b class="txt-rojo">${s.vencidos} vencido${s.vencidos > 1 ? 's' : ''}</b>` : ''}</div></div>`;
      return `<div class="kpi"><div class="small muted">${TRAMOS[k].l}</div><div class="n ${s.productividad == null ? '' : 'txt-' + prodColor(s.productividad, metaProd())}">${s.productividad == null ? '—' : s.productividad + '%'} <span class="small muted">productividad</span></div><div class="small">Eficacia ${s.eficacia ?? '—'}% · Eficiencia ${s.eficiencia ?? '—'}% · mediana ${s.mediana ?? '—'} d${s.vencidos ? ` · <b class="txt-rojo">${s.vencidos} vencido${s.vencidos > 1 ? 's' : ''}</b>` : ''}</div></div>`; };
    const curso = Object.keys(TRAMOS).flatMap(k => tpCasos(k, base).filter(x => x.t.enCurso).map(x => ({ ...x, k }))).sort((a, b) => (b.t.dias - (b.t.meta || 0)) - (a.t.dias - (a.t.meta || 0))).slice(0, 20);
    const colsCurso = [{ h: '', f: x => semDot(x.t.sem) }, { h: 'Cliente', s: x => x.o.cliente || '', f: x => `<a href="#/cliente/${x.o.id}"><b>${esc(x.o.cliente || x.o.id)}</b></a> <span class="small muted">${esc(x.o.proyecto || '')} ${esc(x.o.unidad || '')}</span>` },
      { h: 'Tramo', s: x => x.k, f: x => TRAMOS[x.k].l }, { h: 'Quién lo tiene', s: x => TRAMOS[x.k].quien(x.o).filter(Boolean).join(' · '), f: x => sinDato(TRAMOS[x.k].quien(x.o).filter(Boolean).reverse().join(' · ')) },
      { h: 'Desde', s: x => x.t.ini, f: x => fdate(x.t.ini) }, { h: 'Días / meta', cls: 'r', s: x => x.t.dias - (x.t.meta || 0), f: x => `<b>${x.t.dias}</b> / ${x.t.meta ?? '—'}${x.t.pausa ? ` <span class="small muted">(−${x.t.pausa} espera)</span>` : ''}` },
      { h: 'Motivo', s: x => x.o.con_motivoDemora || '', f: x => x.o.con_motivoDemora ? esc(x.o.con_motivoDemora) : '<span class="muted">—</span>' }];
    const mot = tpMotivos(base), T = tpTendencia(base), probl = tpProblemas(base), falt = tpFaltan(base);
    const sel = (k, label, opts) => `<select data-tpf="${k}"><option value="">${label}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${F[k] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const P = S.params, mf = (k, l) => `<label class="f">${l}<input type="number" min="0" value="${P[k] ?? ''}" data-pk="${k}"></label>`;
    return `${pageHead('Tiempos y productividad', 'Eficacia, eficiencia y productividad de cada banco, ejecutivo, notaría, abogado y del equipo interno, tramo por tramo.',
      `<button class="btn" data-act="tp-excel">Excel</button> <button class="btn" data-act="tp-pdf" title="Varias páginas con todas las tablas">Informe detallado</button> <button class="btn pri" data-act="tp-resumen" title="Una página, visual, para presentar">Resumen ejecutivo</button>`,
      `Cada tramo se mide con dos fechas de la ficha del cliente, en <b>${U}</b>${+P.diasHabiles ? ' (lunes a viernes, sin feriados)' : ''}, y se le resta lo que se esperó al cliente. <b>Mediana</b> = el caso del medio (no la distorsiona un caso extremo). <b>% en meta</b> = casos terminados dentro de la meta. Los casos abiertos se cuentan hasta hoy. Con menos de ${MIN_CASOS} casos terminados verás "pocos casos". Hay dos informes: el <b>Resumen ejecutivo</b> (una página, para presentar) y el <b>Informe detallado</b> (todas las tablas). Ambos se guardan con "Guardar como PDF" en la ventana de impresión y respetan los filtros.`)}
      <div class="filters">
        <label class="small">Terminados desde <input type="month" data-tpf="desde" value="${esc(F.desde)}"></label><label class="small">hasta <input type="month" data-tpf="hasta" value="${esc(F.hasta)}"></label>
        ${sel('banco', 'Todos los bancos', uniq(o => o.banco).map(b => [b, b]))}${sel('fin', 'Todo financiamiento', [['bono', 'Con bono MiVivienda'], ['sinbono', 'Sin bono']])}
        ${sel('foco', 'Informe: todos', [...uniq(o => o.banco).map(b => ['b:' + b, 'Informe del banco ' + b]), ...uniq(o => o.con_notaria).map(n => ['n:' + n, 'Informe de ' + n])])}
        ${F.desde || F.hasta || F.banco || F.fin || F.foco ? '<button class="btn sm" data-act="tp-limpiar">Quitar filtros</button>' : ''}</div>
      <div class="kpis ops-kpis">${['cob', 'ban', 'not', 'abo', 'rl'].map(kpi).join('')}</div>
      ${prodExplicaHtml(false)}
      ${cicloCard(base)}
      <details class="card tp-card tp-metas"><summary class="card-h"><h2>Metas y forma de contar</h2><span class="small muted">Cobranza ${P.metaCob} · Cláusula comercial ${P.metaClCom} · Cláusula banco ${P.metaClBan} · Desembolso → notaría ${P.metaDnot} · Banco ${P.metaBan} · Notaría ${P.metaNot} · Abogado ${P.metaAbo} · Firma RL ${P.metaRl} · Desembolso ${P.metaDes} · Validación ${P.metaVal} (${U})</span></summary>
        <div class="card-b f-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">${mf('metaCob', 'Cobranza de la inicial')}${mf('metaClCom', 'Comercial: firma de la cláusula')}${mf('metaClBan', 'Banco: cláusula → desembolso')}${mf('metaDnot', 'Desembolso → file en notaría')}${mf('metaBan', 'Banco → notaría')}${mf('metaNot', 'Notaría → firma del cliente')}${mf('metaAbo', 'Abogado → firma del cliente')}${mf('metaRl', 'Firma cliente → firma RL')}${mf('metaDes', 'Firma RL → desembolso')}${mf('metaVal', 'Validación legal (interno)')}
          <label class="f">Contar en<select data-pk="diasHabiles"><option value="1" ${+P.diasHabiles ? 'selected' : ''}>Días hábiles (sin sábados, domingos ni feriados)</option><option value="0" ${+P.diasHabiles ? '' : 'selected'}>Días calendario</option></select></label>
          <label class="f" style="grid-column:1/-1">Feriados o días no laborables adicionales <input type="text" data-pt="feriadosExtra" value="${esc(P.feriadosExtra || '')}" placeholder="Ej.: 02/01/2026, 26/12/2026"><span class="small">Los feriados nacionales del Perú (incluidos Jueves y Viernes Santo) ya se descuentan solos.</span></label></div></details>
      ${(() => { const C = cartasPorVencer(base); return C.length ? `<div class="ev-falta tp-avisos" style="background:var(--rojo-bg);color:var(--rojo)"><b>Cartas de aprobación por vencer (${C.length}):</b> ${C.slice(0, 8).map(x => `<a href="#/cliente/${x.o.id}">${esc(x.o.cliente)}</a> ${x.dias < 0 ? `venció hace ${-x.dias} d` : x.dias === 0 ? 'vence hoy' : `vence en ${x.dias} d`}`).join(' · ')}${C.length > 8 ? ` · y ${C.length - 8} más` : ''}</div>` : ''; })()}
      ${falt.length || probl.length ? `<div class="ev-falta tp-avisos">${falt.length ? `<b>Faltan datos para medir:</b> ${falt.join(' · ')}.` : ''}${probl.length ? `${falt.length ? '<br>' : ''}<b>Fechas a revisar (${probl.length}):</b> ${probl.slice(0, 8).map(p => `<a href="#/cliente/${p.o.id}">${esc(p.o.cliente || p.o.id)}</a> — ${esc(p.txt)}`).join(' · ')}${probl.length > 8 ? ` · y ${probl.length - 8} más (ver Excel)` : ''}` : ''}</div>` : ''}
      ${card('Cobranza de la inicial', 'Desde el inicio de la cobranza hasta que se recibe toda la inicial', tabla('tp-cob', 'cob', ['Asistente de cobranza'], false, 'Aún no hay clientes con fecha de inicio de cobranza.'))}
      ${card('Ejecutivos de banco', 'Desde que el ejecutivo recibe el caso hasta que llega a notaría', tabla('tp-ban', 'ban', ['Banco', 'Ejecutivo / asesor'], true, 'Aún no hay clientes con la fecha en que el ejecutivo de banco recibe el caso.'))}
      ${card('Notarías', 'Desde que llega a notaría hasta que firma el cliente', tabla('tp-not', 'not', ['Notaría'], true, 'Aún no hay clientes con la fecha en que llegó a notaría.'))}
      ${card('Abogados de notaría', 'Desde que se asigna el abogado hasta que firma el cliente', tabla('tp-abo', 'abo', ['Notaría', 'Abogado / doctor'], true, 'Aún no hay clientes con la fecha de asignación del abogado.'))}
      ${card('Cláusula: firma de los clientes (comercial)', 'Desde que se envía la cláusula a comercial hasta que la devuelve firmada por el cliente', tabla('tp-clc', 'clc', ['Ejecutivo de ventas'], false, 'Aún no hay cláusulas con fecha de envío a comercial.'))}
      ${card('Cláusula en el banco → desembolso', 'Desde que se envía la cláusula al banco hasta el desembolso', tabla('tp-clb', 'clb', ['Banco'], false, 'Aún no hay cláusulas con fecha de envío al banco.'))}
      ${card('Desembolso → file en notaría', 'Desde el desembolso hasta que el file de desembolso ingresa a notaría', tabla('tp-dnot', 'dnot', ['Notaría'], false, 'Aún no hay desembolsos con fecha.'))}
      ${card('Equipo interno', 'Validación legal y firma del representante legal: lo que depende de nosotros', `<div class="ops-tw">${tbl('tp-val', colsDe(['Asistente legal']), tpGrupos('val', base), 'Sin casos con fecha de asignación y validación.')}</div><div class="ops-tw">${tbl('tp-rl', colsDe(['Empresa (firma RL)']), tpGrupos('rl', base), 'Sin casos con firma del cliente.')}</div>`)}
      ${card('Desembolso', 'Desde la firma del representante legal hasta el desembolso del banco', tabla('tp-des', 'des', ['Banco'], false, 'Sin casos con firma del representante legal.'))}
      ${card('Motivos de demora', 'Dónde se pierde el tiempo: las primeras filas explican la mayoría de los retrasos', mot.length ? `<div class="ops-tw"><table><thead><tr><th>Motivo</th><th class="r">Casos</th><th class="r">%</th><th class="r">% acumulado</th><th class="r">Fuera de meta</th></tr></thead><tbody>${mot.map(m => `<tr><td>${esc(m.motivo)}<div class="tp-bar"><i style="width:${m.pct}%"></i></div></td><td class="r">${m.n}</td><td class="r">${m.pct}%</td><td class="r">${m.acum}%</td><td class="r">${m.fuera}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Aún no hay motivos de demora registrados. Se elige en la ficha del cliente → Contratos → "Motivo principal de demora".</div>')}
      ${card('Tendencia de los últimos 6 meses', `Mediana en ${U} y % en meta de los casos terminados cada mes`, `<div class="ops-tw"><table><thead><tr><th>Tramo</th>${T.meses.map(m => `<th class="r">${mesTxt(m)}</th>`).join('')}</tr></thead><tbody>${T.filas.map(f => `<tr><td>${esc(f.l)}</td>${f.cel.map(c => `<td class="r">${c.n ? `<b>${c.med}</b> <span class="small muted">· ${c.ok}% · ${c.n}</span>` : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)}
      ${card('Casos abiertos más críticos', 'Los 20 más pasados de su meta (o más cerca de vencer)', `<div class="ops-tw">${tbl('tp-cur', colsCurso, curso, 'No hay casos abiertos en estos tramos.')}</div>`)}`;
  }
  /* ---- Excel: resumen, cada tabla, motivos, tendencia, detalle por cliente y fechas a revisar ---- */
  function tpExcel() {
    const base = tpBase(), U = unidadDias(), wb = XLSX.utils.book_new(), F = tpF();
    const add = (name, data, cols) => { const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ 'Sin datos': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' }); ws['!cols'] = (cols || Object.keys(data[0] || { x: 1 })).map(h => ({ wch: Math.max(12, Math.min(40, String(h).length + 4)) })); if (data.length) ws['!autofilter'] = { ref: ws['!ref'] }; XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31)); };
    const fila = (s) => ({ Casos: s.n, Terminados: s.hechos, [`Mediana (${U})`]: s.mediana ?? '', Promedio: s.promedio ?? '', 'Más rápido': s.min ?? '', 'Más lento': s.max ?? '', [`Meta (${U})`]: s.meta ?? '', 'EFICACIA %': s.eficacia ?? '', 'EFICIENCIA %': s.eficiencia ?? '', 'PRODUCTIVIDAD %': s.productividad ?? '', '% en meta': s.enMeta ?? '', 'En curso': s.curso, 'Vencidos en curso': s.vencidos, 'Por vencer': s.porVencer, 'Obs. promedio por caso': s.obsProm ?? '', '% sin observaciones': s.sinObs ?? '', [`Pocos casos (<${MIN_CASOS})`]: s.pocos ? 'Sí' : '' });
    add('Resumen', Object.keys(TRAMOS).map(k => ({ Tramo: TRAMOS[k].l, ...fila(tpStats(tpCasos(k, base))) })));
    const grp = (name, k, heads) => add(name, tpGrupos(k, base).map(g => ({ ...Object.fromEntries(heads.map((h, i) => [h, g.ks[i] || '(sin registrar)'])), ...fila(g.s) })));
    grp('Cobranza', 'cob', ['Asistente de cobranza']); grp('Cláusula comercial', 'clc', ['Ejecutivo de ventas']); grp('Cláusula banco', 'clb', ['Banco']); grp('Desembolso a notaría', 'dnot', ['Notaría']); grp('Ejecutivos de banco', 'ban', ['Banco', 'Ejecutivo']); grp('Notarías', 'not', ['Notaría']); grp('Abogados', 'abo', ['Notaría', 'Abogado']);
    grp('Validación legal', 'val', ['Asistente legal']); grp('Firma RL', 'rl', ['Empresa']); grp('Desembolso', 'des', ['Banco']);
    add('Motivos de demora', tpMotivos(base).map(m => ({ Motivo: m.motivo, Casos: m.n, '%': m.pct, '% acumulado': m.acum, 'Fuera de meta': m.fuera })));
    const T = tpTendencia(base); add('Tendencia', T.filas.map(f => ({ Tramo: f.l, ...Object.fromEntries(T.meses.flatMap((m, i) => [[`${mesTxt(m)} mediana`, f.cel[i].med ?? ''], [`${mesTxt(m)} % meta`, f.cel[i].ok ?? ''], [`${mesTxt(m)} casos`, f.cel[i].n]])) })));
    const xd = (s) => s ? xlDate(s) : '';
    add('Detalle por cliente', base.map(o => { const x = { ID: o.id, Cliente: o.cliente, Proyecto: o.proyecto, Unidad: o.unidad, Banco: o.banco, 'Ejecutivo de banco': o.ejecBanco, 'Bono MiVivienda': Number(o.bono) > 0 ? 'Sí' : 'No', Notaría: o.con_notaria, Abogado: o.con_abogado, 'Asistente legal': o.con_asistente, 'Motivo de demora': o.con_motivoDemora || '', 'Obs. banco': o.con_banObs ?? '', 'Obs. notaría': o.con_notObs ?? '', 'Espera cliente banco': o.con_banPausa ?? '', 'Espera cliente notaría': o.con_notPausa ?? '', 'Datos estimados (~)': Object.entries(o.fechaInfo || {}).filter(([, v]) => v && v.tipo === 'estimada').map(([k]) => CRM.FIELD_LABEL[k] || k).join('; '), 'Datos no ubicados': Object.entries(o.fechaInfo || {}).filter(([, v]) => v && v.tipo === 'noUbicada').map(([k]) => CRM.FIELD_LABEL[k] || k).join('; ') };
      Object.entries(TRAMOS).forEach(([k, t]) => { const r = tramo(o, k); x[`${t.l} · inicio`] = xd(o[t.ini]); x[`${t.l} · fin`] = xd(o[t.fin]); x[`${t.l} · días`] = r.dias ?? ''; x[`${t.l} · estado`] = r.dias == null ? '' : (r.enCurso ? 'En curso · ' : 'Terminado · ') + ({ verde: 'en meta', amarillo: 'por vencer', rojo: 'fuera de meta' }[r.sem] || ''); });
      return x; }));
    { const C = cicloResumen(base); add('Ciclo de la venta', [...C.segs.map(x => ({ Tramo: x.de + ' → ' + x.a, [`Mediana (${U})`]: x.med ?? '', 'Casos': x.n, '% del ciclo': x.med && C.suma ? Math.round(x.med * 100 / C.suma) : '' })), { Tramo: 'Venta → desembolso (real)', [`Mediana (${U})`]: C.desemb.med ?? '', Casos: C.desemb.n }, { Tramo: 'Venta → inscripción (real)', [`Mediana (${U})`]: C.insc.med ?? '', Casos: C.insc.n }]); }
    add('Fechas a revisar', tpProblemas(base).map(p => ({ ID: p.o.id, Cliente: p.o.cliente, Problema: p.txt })));
    const filtros = [F.desde && 'desde ' + mesTxt(F.desde), F.hasta && 'hasta ' + mesTxt(F.hasta), F.banco && 'banco ' + F.banco, F.fin && (F.fin === 'bono' ? 'con bono' : 'sin bono'), F.foco && F.foco.slice(2), ui.proy && 'proyecto ' + ui.proy].filter(Boolean).join(' · ') || 'ninguno';
    add('Metodología', [{ Concepto: 'Generado', Detalle: new Date().toLocaleString('es-PE') + ' por ' + (S.actor || '') }, { Concepto: 'Filtros', Detalle: filtros }, { Concepto: 'Unidad', Detalle: U + (+S.params.diasHabiles ? ' (lunes a viernes, sin feriados nacionales del Perú ni los adicionales configurados)' : '') },
      ...Object.values(TRAMOS).map(t => ({ Concepto: t.l, Detalle: `Desde "${CRM.FIELD_LABEL[t.ini]}" hasta "${CRM.FIELD_LABEL[t.fin]}". Meta: ${S.params[t.meta]} ${U}.${t.pausa ? ' Se descuentan los días esperando al cliente.' : ''}` })),
      ...PROD_DEF.map(d => ({ Concepto: d.k.toUpperCase(), Detalle: `${d.q} ${d.f}. Ejemplo: ${d.ej}. Meta: ${d.meta ? S.params[d.meta] : metaProd()} %.` })),
      ...PROD_REF.map(([a, b]) => ({ Concepto: 'Referencia: ' + a, Detalle: b })),
      { Concepto: 'Mediana', Detalle: 'El valor del caso del medio. No se distorsiona por un caso extremo.' }, { Concepto: '% en meta', Detalle: 'Casos terminados con días ≤ meta, sobre el total de terminados.' },
      { Concepto: 'Período', Detalle: 'Los casos terminados se filtran por la fecha de fin del tramo. Los casos en curso se incluyen siempre, contados hasta hoy.' }]);
    XLSX.writeFile(wb, `Tiempos_y_productividad_${iso(today())}.xlsx`, { cellDates: true }); toast('Excel generado');
  }
  /* ---- Informe PDF: página lista para imprimir o "Guardar como PDF" ---- */
  /* ---- Resumen ejecutivo: una página, muy visual, presentada por el Área de Contratos y Cobranzas ---- */
  function tpResumen() {
    const base = tpBase(), U = unidadDias(), F = tpF(), P = S.params, mE = +P.metaEficacia, mI = +P.metaEficiencia, mP = metaProd();
    const COL = { verde: '#1c8658', amar: '#b7791f', rojo: '#c0392b' };
    const col = (v, m) => v == null ? '#9aa8a6' : COL[prodColor(v, m)];
    const foco = F.foco ? (F.foco.startsWith('b:') ? 'Banco ' + F.foco.slice(2) : F.foco.slice(2)) : '';
    const periodo = F.desde || F.hasta ? `${F.desde ? mesTxt(F.desde) : 'Inicio'} – ${F.hasta ? mesTxt(F.hasta) : 'hoy'}` : 'Todo el historial';
    const filtros = [F.banco && 'Banco ' + F.banco, F.fin && (F.fin === 'bono' ? 'Con bono MiVivienda' : 'Sin bono'), ui.proy && 'Proyecto ' + ui.proy].filter(Boolean).join(' · ');
    // indicador global: todos los tramos menos "abogado" (es parte del tramo de notaría y lo contaría dos veces)
    const glob = prodDe(['cob', 'val', 'ban', 'not', 'rl', 'des'].flatMap(k => tpCasos(k, base).map(x => ({ cerrado: !x.t.enCurso, dias: x.t.dias, meta: x.t.meta, vencido: x.t.sem === 'rojo' }))));
    const dona = (v, m, l, q) => { const R = 44, C = 2 * Math.PI * R, p = Math.max(0, Math.min(100, v || 0));
      return `<div class="g"><svg viewBox="0 0 110 110" aria-hidden="true"><circle cx="55" cy="55" r="${R}" fill="none" stroke="#e7ecea" stroke-width="12"/><circle cx="55" cy="55" r="${R}" fill="none" stroke="${col(v, m)}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${p / 100 * C} ${C}" transform="rotate(-90 55 55)"/><text x="55" y="61" text-anchor="middle" font-size="22" font-weight="700" fill="#17302d">${v == null ? '—' : v + '%'}</text></svg><b>${l}</b><span>${q}</span><em style="color:${col(v, m)}">${v == null ? 'Sin datos' : v >= m ? '✔ Cumple la meta' : 'Meta ' + m + '%'}</em></div>`; };
    const tr = ['cob', 'clc', 'clb', 'ban', 'not', 'abo', 'val', 'rl', 'des', 'dnot'].map(k => ({ k, s: tpStats(tpCasos(k, base)) }));
    const barras = tr.map(({ k, s }) => `<div class="tr"><span class="tl">${esc(TRAMOS[k].l.replace(' (interno)', ''))}${/interno/.test(TRAMOS[k].l) ? ' <i>interno</i>' : ''}</span><div class="tb"><i style="width:${s.productividad ?? 0}%;background:${col(s.productividad, mP)}"></i><u style="left:${mP}%"></u></div><b style="color:${col(s.productividad, mP)}">${s.productividad == null ? '—' : s.productividad + '%'}</b><small>${s.mediana == null ? '' : s.mediana + ' d'}</small></div>`).join('');
    // destacados y a mejorar (solo grupos con casos suficientes)
    const lideres = [['ban', 'Ejecutivo de banco'], ['not', 'Notaría'], ['abo', 'Abogado']].map(([k, l]) => { const G = tpGrupos(k, base).filter(g => !g.s.pocos && g.s.productividad != null).sort((a, b) => b.s.productividad - a.s.productividad); return { l, mej: G[0], peor: G.length > 1 ? G[G.length - 1] : null }; }).filter(x => x.mej);
    const nom = (g) => esc(g.ks.filter(Boolean).reverse().join(' · ') || '(sin registrar)');
    const C = cicloResumen(base);
    const ciclo = C.segs.some(x => x.med) ? `<div class="cy">${C.segs.filter(x => x.med).map(x => `<i style="flex:${x.med};background:${CICLO_COL[x.i]}" title="${esc(x.de)} → ${esc(x.a)}">${x.med}</i>`).join('')}</div><div class="cyl">${C.segs.filter(x => x.med).map(x => `<span><b style="background:${CICLO_COL[x.i]}"></b>${esc(x.de.replace('Ingreso de la venta', 'Venta').replace('Firma del representante legal', 'Firma RL'))} → ${esc(x.a.replace('Firma del representante legal', 'Firma RL').replace('Inscripción SUNARP', 'SUNARP'))}</span>`).join('')}</div>` : '<p class="m">Aún sin fechas suficientes para el ciclo.</p>';
    const venc = tr.filter(x => x.k !== 'abo').reduce((t, x) => t + x.s.vencidos, 0), mot = tpMotivos(base), CG = cargaDatos(), sobre = CG.filas.filter(f => f.estado === 'alta');
    const largo = C.suma ? [...C.segs].sort((a, b) => (b.med || 0) - (a.med || 0))[0] : null;
    const alertas = [
      (() => { const C = cartasPorVencer(base); return C.length ? ['', `<b>${C.length} carta${C.length > 1 ? 's' : ''} de aprobación</b> vence${C.length > 1 ? 'n' : ''} en 15 días o menos sin desembolso.`] : null; })(),
      venc ? ['', `<b>${venc} casos abiertos</b> superaron su meta de tiempo.`] : ['', 'No hay casos abiertos fuera de meta.'],
      mot.length ? ['', `Principal causa de demora: <b>${esc(mot[0].motivo)}</b> (${mot[0].pct}%).`] : null,
      largo && largo.med ? ['', `Tramo más largo del ciclo: <b>${esc(largo.de)} → ${esc(largo.a)}</b> (${Math.round(largo.med * 100 / C.suma)}%).`] : null,
      (() => { const Q = calidadDatos(); return Q.pct == null ? null : [Q.pct >= 95 ? '' : '', `Datos completos del área: <b>${Q.pct}%</b>${Q.pct < 95 ? ` · faltan ${Q.req - Q.ok} datos obligatorios` : ''}.`]; })(),
      sobre.length ? ['', `${sobre.length === 1 ? 'Una persona' : sobre.length + ' personas'} con sobrecarga: <b>${sobre.map(f => esc(f.name)).join(', ')}</b>.`] : ['', 'Carga del equipo pareja.']].filter(Boolean);
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Resumen ejecutivo · Contratos y Cobranzas · ${fdate(iso(today()))}</title><style>
      @page{size:A4 portrait;margin:10mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      body{font:11px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#17302d;margin:0;padding:16px;background:#fff}
      .pg{max-width:190mm;margin:0 auto;display:grid;gap:12px}
      .hd{background:#0f6f6a;color:#fff;border-radius:12px;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px}
      .hd small{display:block;opacity:.85;font-size:10px;letter-spacing:.08em;text-transform:uppercase}.hd h1{margin:2px 0 0;font-size:20px}.hd p{margin:3px 0 0;opacity:.9}
      .hd .lg{background:#fff;color:#0f6f6a;font-weight:800;border-radius:10px;width:46px;height:46px;display:grid;place-items:center;font-size:16px;flex:0 0 auto}
      .gs{display:grid;grid-template-columns:repeat(3,1fr) 1.15fr;gap:10px;align-items:stretch}
      .g,.cyc{border:1px solid #dfe7e5;border-radius:12px;padding:10px;display:grid;justify-items:center;text-align:center;gap:2px}.g svg{width:96px;height:96px}.g b{font-size:13px}.g span{color:#5d716e;font-size:10px}.g em{font-style:normal;font-weight:600;font-size:10.5px}
      .g.x{position:relative}.op{position:absolute}
      .cyc{justify-items:start;text-align:left;background:#f4f8f7}.cyc .n{font-size:30px;font-weight:800;line-height:1}.cyc span{color:#5d716e}
      h2{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#0f6f6a;margin:0 0 6px}
      .bx{border:1px solid #dfe7e5;border-radius:12px;padding:12px 14px}
      .tr{display:grid;grid-template-columns:150px 1fr 42px 34px;align-items:center;gap:8px;margin:5px 0}.tl{font-size:10.5px}.tl i{font-style:normal;color:#5d716e;font-size:9px;border:1px solid #cfd9d7;border-radius:6px;padding:0 4px}
      .tb{position:relative;height:12px;background:#eef2f1;border-radius:6px}.tb i{position:absolute;left:0;top:0;bottom:0;border-radius:6px}.tb u{position:absolute;top:-3px;bottom:-3px;border-left:2px dashed #17302d}
      .tr b{text-align:right;font-size:12px}.tr small{color:#5d716e;text-align:right}
      .two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      .ld{display:grid;gap:6px}.ld div{display:grid;grid-template-columns:auto 1fr auto;gap:8px;align-items:center;font-size:10.5px}.ld .t{color:#5d716e;font-size:9.5px;text-transform:uppercase;letter-spacing:.04em}
      .pill{font-weight:700;border-radius:10px;padding:1px 8px;color:#fff;font-size:10.5px}
      .cy{display:flex;height:22px;border-radius:6px;overflow:hidden}.cy i{display:grid;place-items:center;color:#fff;font-style:normal;font-weight:700;font-size:10px;min-width:18px}
      .cyl{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px;font-size:9.5px;color:#405250}.cyl b{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:-1px}
      .al{display:grid;gap:6px;margin:0;padding:0;list-style:none}.al li{display:flex;gap:8px;align-items:flex-start;font-size:11px}
      .ft{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;border-top:2px solid #0f6f6a;padding-top:8px;font-size:9.5px;color:#5d716e}.ft b{color:#17302d;font-size:11px}
      .sig{text-align:center;min-width:170px}.sig div{border-top:1px solid #17302d;margin-top:26px;padding-top:3px;color:#17302d}
      .m{color:#5d716e;margin:0}.np{background:#fff8e1;border:1px solid #f0d58a;padding:8px;border-radius:6px;margin-bottom:10px}
      @media print{body{padding:0}.np{display:none}}</style></head><body>
      <p class="np">Para guardarlo como PDF elige <b>"Guardar como PDF"</b> en Destino de la ventana de impresión.</p>
      <div class="pg">
        <div class="hd"><div><small>Área de Contratos y Cobranzas presenta</small><h1>Resumen ejecutivo de productividad${foco ? ' · ' + esc(foco) : ''}</h1><p>${esc(periodo)}${filtros ? ' · ' + esc(filtros) : ''} · ${fdate(iso(today()))}</p></div><div class="lg">MG</div></div>
        <div class="gs">${dona(glob.eficacia, mE, 'Eficacia', '¿Se terminó lo que tocaba?')}${dona(glob.eficiencia, mI, 'Eficiencia', '¿Con cuánto tiempo?')}${dona(glob.productividad, mP, 'Productividad', 'Eficacia × Eficiencia')}
          <div class="cyc"><h2>Ciclo de la venta</h2><div class="n">${C.desemb.med ?? '—'}</div><span>${U} de la venta al desembolso (mediana, ${C.desemb.n} casos)</span><div style="margin-top:6px"><b>${C.insc.med ?? '—'}</b> <span>${U} hasta la inscripción</span></div></div></div>
        <div class="bx"><h2>Productividad por tramo <span class="m" style="text-transform:none;letter-spacing:0;font-weight:400">· la línea punteada es la meta (${mP}%) · días = mediana</span></h2>${barras}</div>
        <div class="bx"><h2>Ciclo completo de la venta (mediana en ${U})</h2>${ciclo}</div>
        <div class="two">
          <div class="bx"><h2>Destacados y a mejorar</h2>${lideres.length ? `<div class="ld">${lideres.map(x => `<div><span class="t">${x.l}</span><span>${nom(x.mej)}</span><span class="pill" style="background:${col(x.mej.s.productividad, mP)}">${x.mej.s.productividad}%</span></div>${x.peor && x.peor !== x.mej ? `<div><span class="t"></span><span>↗ ${nom(x.peor)}</span><span class="pill" style="background:${col(x.peor.s.productividad, mP)}">${x.peor.s.productividad}%</span></div>` : ''}`).join('')}</div>` : '<p class="m">Faltan casos terminados para comparar (mínimo 3 por cada uno).</p>'}</div>
          <div class="bx"><h2>Puntos de atención</h2><ul class="al">${alertas.map(([i, t]) => `<li><span>${i}</span><span>${t}</span></li>`).join('')}</ul></div></div>
        <div class="ft"><div><b>Área de Contratos y Cobranzas · Grupo MG</b><br>Productividad = Eficacia × Eficiencia (ISO 9000:2015; Gutiérrez Pulido). Metas: eficacia ${mE}%, eficiencia ${mI}%, productividad ${mP}%. Tiempos en ${U}.<br>Generado desde el CRM por ${esc(S.actor || '')}. El detalle completo está en el Informe detallado.</div>
          <div class="sig"><div>Jefatura del Área de Contratos y Cobranzas</div></div></div>
      </div></body></html>`;
    const w = window.open('', '_blank'); if (!w) return toast('Permite las ventanas emergentes para generar el resumen');
    w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 500);
  }

  function tpInforme() {
    const base = tpBase(), U = unidadDias(), F = tpF(), P = S.params;
    const titulo = F.foco ? (F.foco.startsWith('b:') ? 'Informe de productividad · Banco ' + F.foco.slice(2) : 'Informe de productividad · ' + F.foco.slice(2)) : 'Informe de tiempos y productividad';
    const periodo = F.desde || F.hasta ? `Casos terminados ${F.desde ? 'desde ' + mesTxt(F.desde) : ''} ${F.hasta ? 'hasta ' + mesTxt(F.hasta) : ''}` : 'Todos los casos registrados';
    const filtros = [F.banco && 'Banco: ' + F.banco, F.fin && (F.fin === 'bono' ? 'Con bono MiVivienda' : 'Sin bono'), ui.proy && 'Proyecto: ' + ui.proy].filter(Boolean).join(' · ');
    const pctTxt = (p, meta) => p == null ? '—' : `<span class="b ${{ verde: 'v', amar: 'a', rojo: 'r' }[prodColor(p, meta ?? 80)]}">${p}%</span>`;
    const mE = +P.metaEficacia, mI = +P.metaEficiencia, mP = metaProd();
    const res = Object.keys(TRAMOS).map(k => ({ k, s: tpStats(tpCasos(k, base)) }));
    const top = res.filter(x => ['cob', 'ban', 'not', 'rl'].includes(x.k));
    const barras = (k, heads) => { const G = tpGrupos(k, base).filter(g => g.s.mediana != null), mx = Math.max(1, ...G.map(g => Math.max(g.s.mediana, g.s.meta || 0)));
      if (!G.length) return '<p class="m">Sin casos terminados en este tramo.</p>';
      return `<table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}<th>Mediana vs. meta (${U})</th><th class="r">Casos</th><th class="r">Eficacia</th><th class="r">Eficiencia</th><th class="r">Productividad</th><th class="r">En curso</th></tr></thead><tbody>${G.map(g => `<tr>${heads.map((h, i) => `<td>${esc(g.ks[i] || '(sin registrar)')}</td>`).join('')}<td style="width:26%"><div class="bar"><i class="${g.s.meta && g.s.mediana > g.s.meta ? 'r' : 'v'}" style="width:${g.s.mediana * 100 / mx}%"></i>${g.s.meta ? `<u style="left:${g.s.meta * 100 / mx}%"></u>` : ''}</div><small>${g.s.mediana}${g.s.pocos ? ' · pocos casos' : ''}</small></td><td class="r">${g.s.hechos}</td><td class="r">${pctTxt(g.s.eficacia, mE)}</td><td class="r">${pctTxt(g.s.eficiencia, mI)}</td><td class="r"><b>${pctTxt(g.s.productividad, mP)}</b></td><td class="r">${g.s.curso}${g.s.vencidos ? ` (${g.s.vencidos} venc.)` : ''}</td></tr>`).join('')}</tbody></table>`; };
    // hallazgos automáticos para el resumen ejecutivo
    const hall = [];
    top.forEach(({ k, s }) => { if (s.productividad != null && !s.pocos) hall.push(`<b>${TRAMOS[k].l}:</b> productividad ${s.productividad}% (eficacia ${s.eficacia}% × eficiencia ${s.eficiencia}%; meta ${mP}%) · mediana ${s.mediana} ${U}.${s.productividad < mP ? ` Lo que más la baja: ${s.eficacia < mE ? 'casos abiertos fuera de plazo (eficacia)' : 'el tiempo que toma cada caso (eficiencia)'}.` : ''}`); });
    ['ban', 'not', 'abo'].forEach(k => { const G = tpGrupos(k, base).filter(g => !g.s.pocos && g.s.productividad != null); if (G.length < 2) return; const mej = [...G].sort((a, b) => b.s.productividad - a.s.productividad || a.s.mediana - b.s.mediana)[0], peor = [...G].sort((a, b) => a.s.productividad - b.s.productividad || b.s.mediana - a.s.mediana)[0];
      if (mej !== peor) hall.push(`<b>${TRAMOS[k].c}:</b> mayor productividad ${esc(mej.ks.filter(Boolean).join(' · '))} (${mej.s.productividad}%); a mejorar ${esc(peor.ks.filter(Boolean).join(' · '))} (${peor.s.productividad}%: eficacia ${peor.s.eficacia}%, eficiencia ${peor.s.eficiencia}%).`); });
    { const E = base.filter(o => (D.get(o.id) || {}).state && D.get(o.id).state.for === 'espera'); if (E.length) { const pr = [...new Set(E.map(o => o.proyecto).filter(Boolean))], fx = E.map(o => o.for_bfReapertura).filter(Boolean).sort()[0];
      hall.push(`<b>${E.length} ${E.length === 1 ? 'venta en espera' : 'ventas en espera'} por bien futuro</b> (${esc(pr.join(', ') || 'sin proyecto')}${fx ? `; próxima reapertura ${fdate(fx)}` : ''}): aún no se pueden inscribir y no cuentan como vencidas.`); } }
    const venc = res.reduce((t, x) => t + x.s.vencidos, 0); if (venc) hall.push(`<b>${venc} casos abiertos ya superaron su meta</b> y requieren seguimiento (ver lista al final).`);
    const mot = tpMotivos(base); if (mot.length) hall.push(`<b>Principal causa de demora:</b> ${esc(mot[0].motivo)} (${mot[0].pct}% de los casos con motivo registrado)${mot[1] ? `, seguida de ${esc(mot[1].motivo)} (${mot[1].pct}%)` : ''}.`);
    const falt = tpFaltan(base), probl = tpProblemas(base); if (falt.length || probl.length) hall.push(`<b>Calidad de datos:</b> ${[...falt, probl.length ? `${probl.length} ${probl.length === 1 ? 'fecha' : 'fechas'} por revisar` : ''].filter(Boolean).join('; ')}.`);
    const T = tpTendencia(base);
    const curso = Object.keys(TRAMOS).flatMap(k => tpCasos(k, base).filter(x => x.t.enCurso && x.t.sem === 'rojo').map(x => ({ ...x, k }))).sort((a, b) => (b.t.dias - b.t.meta) - (a.t.dias - a.t.meta)).slice(0, 25);
    const sec = (t, h) => `<section><h2>${t}</h2>${h}</section>`;
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)} · ${fdate(iso(today()))}</title><style>
      @page{size:A4;margin:14mm 12mm}*{box-sizing:border-box}body{font:11px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1d2b2a;margin:0;padding:18px;background:#fff}
      header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #0f6f6a;padding-bottom:8px;margin-bottom:12px}h1{font-size:19px;margin:0;color:#0f6f6a}header p{margin:2px 0 0;color:#5b6b6a}
      .logo{background:#0f6f6a;color:#fff;font-weight:800;border-radius:8px;width:38px;height:38px;display:grid;place-items:center;font-size:14px}
      h2{font-size:13px;margin:16px 0 6px;color:#0f6f6a;border-bottom:1px solid #d9e2e1;padding-bottom:3px}section{break-inside:avoid-page}
      .kp{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.kp div{border:1px solid #d9e2e1;border-radius:8px;padding:8px}.kp b{font-size:20px;display:block}.kp small{color:#5b6b6a}
      table{width:100%;border-collapse:collapse;margin:4px 0}th{background:#eef4f3;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.03em;color:#405250}th,td{padding:4px 6px;border-bottom:1px solid #e3e9e8;vertical-align:middle}.r{text-align:right}
      .b{padding:1px 6px;border-radius:9px;font-weight:600}.b.v{background:#dff3e6;color:#156b35}.b.a{background:#fbefd0;color:#8a5a00}.b.r{background:#fbe0de;color:#a3241b}
      .bar{position:relative;height:9px;background:#eef2f1;border-radius:5px;margin-bottom:1px}.bar i{position:absolute;left:0;top:0;bottom:0;border-radius:5px}.bar i.v{background:#2e9e5b}.bar i.r{background:#d9534f}.bar u{position:absolute;top:-3px;bottom:-3px;border-left:2px dashed #1d2b2a}
      ul{margin:4px 0;padding-left:18px}li{margin:2px 0}.m{color:#5b6b6a}footer{margin-top:16px;border-top:1px solid #d9e2e1;padding-top:6px;color:#5b6b6a;font-size:9.5px}
      @media print{body{padding:0}.np{display:none}}</style></head><body>
      <p class="np" style="background:#fff8e1;border:1px solid #f0d58a;padding:8px;border-radius:6px">Para guardarlo como PDF elige <b>"Guardar como PDF"</b> en Destino de la ventana de impresión.</p>
      <header><div><p style="margin:0 0 2px;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#0f6f6a;font-weight:700">Área de Contratos y Cobranzas presenta</p><h1>${esc(titulo)}</h1><p>${esc(periodo)}${filtros ? ' · ' + esc(filtros) : ''} · Tiempos en ${U}</p></div><div style="text-align:right"><div class="logo" style="margin-left:auto">MG</div><p>Grupo MG · Área de Contratos y Cobranzas<br>${fdate(iso(today()))}</p></div></header>
      ${sec('Indicadores principales', `<div class="kp">${top.map(({ k, s }) => `<div><small>${esc(TRAMOS[k].l)}</small><b>${s.productividad == null ? '—' : pctTxt(s.productividad, mP)}</b><small>productividad · eficacia ${s.eficacia ?? '—'}% × eficiencia ${s.eficiencia ?? '—'}% · mediana ${s.mediana ?? '—'} ${U}</small></div>`).join('')}</div>`)}
      ${(() => { const C = cicloResumen(base); if (!C.segs.some(x => x.n)) return ''; return sec('Ciclo completo de la venta', `<p>Mediana de la venta al desembolso: <b>${C.desemb.med ?? '—'} ${U}</b> (${C.desemb.n} casos) · a la inscripción: <b>${C.insc.med ?? '—'} ${U}</b> (${C.insc.n} casos).</p><div style="display:flex;height:22px;border-radius:5px;overflow:hidden;margin:6px 0">${C.segs.filter(x => x.med).map(x => `<div style="flex:${x.med};background:${CICLO_COL[x.i]};color:#fff;font-size:10px;display:grid;place-items:center;-webkit-print-color-adjust:exact;print-color-adjust:exact">${x.med}</div>`).join('')}</div><table><tbody>${C.segs.map(x => `<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${CICLO_COL[x.i]};-webkit-print-color-adjust:exact;print-color-adjust:exact"></span> ${esc(x.de)} → ${esc(x.a)}</td><td class="r"><b>${x.med ?? '—'}</b> ${U}</td><td class="r">${x.med && C.suma ? Math.round(x.med * 100 / C.suma) + '%' : '—'}</td><td class="r">${x.n} casos</td></tr>`).join('')}</tbody></table>`); })()}
      ${sec('Resumen ejecutivo', hall.length ? `<ul>${hall.map(h => `<li>${h}</li>`).join('')}</ul>` : '<p class="m">Aún no hay suficientes casos terminados para sacar conclusiones.</p>')}
      ${sec('Cobranza de la inicial · por asistente', barras('cob', ['Asistente de cobranza']))}
      ${sec('Cláusula · firma de los clientes por ejecutivo de ventas', barras('clc', ['Ejecutivo de ventas']))}
      ${sec('Cláusula en el banco → desembolso', barras('clb', ['Banco']))}
      ${sec('Ejecutivos de banco · banco → notaría', barras('ban', ['Banco', 'Ejecutivo']))}
      ${sec('Notarías · llegada → firma del cliente', barras('not', ['Notaría']))}
      ${sec('Abogados de notaría · asignación → firma del cliente', barras('abo', ['Notaría', 'Abogado']))}
      ${sec('Equipo interno', barras('val', ['Asistente legal']) + barras('rl', ['Empresa (firma del representante legal)']))}
      ${sec('Desembolso · firma RL → desembolso', barras('des', ['Banco']))}
      ${sec('Resumen por tramo', `<table><thead><tr><th>Tramo</th><th class="r">Meta</th><th class="r">Terminados</th><th class="r">Mediana</th><th class="r">Eficacia</th><th class="r">Eficiencia</th><th class="r">Productividad</th><th class="r">En curso</th><th class="r">Vencidos</th><th class="r">% sin obs.</th></tr></thead><tbody>${res.map(({ k, s }) => `<tr><td>${esc(TRAMOS[k].l)}</td><td class="r">${s.meta ?? '—'}</td><td class="r">${s.hechos}</td><td class="r">${s.mediana ?? '—'}</td><td class="r">${pctTxt(s.eficacia, mE)}</td><td class="r">${pctTxt(s.eficiencia, mI)}</td><td class="r"><b>${pctTxt(s.productividad, mP)}</b></td><td class="r">${s.curso}</td><td class="r">${s.vencidos}</td><td class="r">${s.sinObs == null ? '—' : s.sinObs + '%'}</td></tr>`).join('')}</tbody></table>`)}
      ${mot.length ? sec('Motivos de demora', `<table><thead><tr><th>Motivo</th><th style="width:35%"></th><th class="r">Casos</th><th class="r">%</th><th class="r">% acumulado</th></tr></thead><tbody>${mot.map(m => `<tr><td>${esc(m.motivo)}</td><td><div class="bar"><i class="r" style="width:${m.pct}%"></i></div></td><td class="r">${m.n}</td><td class="r">${m.pct}%</td><td class="r">${m.acum}%</td></tr>`).join('')}</tbody></table>`) : ''}
      ${sec('Tendencia de los últimos 6 meses (mediana · % en meta)', `<table><thead><tr><th>Tramo</th>${T.meses.map(m => `<th class="r">${mesTxt(m)}</th>`).join('')}</tr></thead><tbody>${T.filas.map(f => `<tr><td>${esc(f.l)}</td>${f.cel.map(c => `<td class="r">${c.n ? `${c.med} · ${c.ok}%` : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table>`)}
      ${sec('Casos abiertos fuera de meta', curso.length ? `<table><thead><tr><th>Cliente</th><th>Tramo</th><th>Quién lo tiene</th><th>Desde</th><th class="r">Días / meta</th><th>Motivo</th></tr></thead><tbody>${curso.map(x => `<tr><td>${esc(x.o.cliente || x.o.id)} <span class="m">${esc(x.o.proyecto || '')} ${esc(x.o.unidad || '')}</span></td><td>${esc(TRAMOS[x.k].l)}</td><td>${esc(TRAMOS[x.k].quien(x.o).filter(Boolean).reverse().join(' · ') || '—')}</td><td>${fdate(x.t.ini)}</td><td class="r"><b>${x.t.dias}</b> / ${x.t.meta}</td><td>${esc(x.o.con_motivoDemora || '—')}</td></tr>`).join('')}</tbody></table>` : '<p class="m">No hay casos abiertos fuera de meta. </p>')}
      ${sec('Cómo medimos la productividad', `<table><thead><tr><th>Indicador</th><th>Pregunta</th><th>Cálculo</th><th>Ejemplo</th><th class="r">Meta</th></tr></thead><tbody>${PROD_DEF.map(d => `<tr><td><b>${d.k}</b></td><td>${d.q}</td><td>${d.f}</td><td>${d.ej}</td><td class="r">${d.meta ? P[d.meta] : mP}%</td></tr>`).join('')}</tbody></table><p class="m" style="margin:6px 0 2px"><b>Referencias:</b></p><ul>${PROD_REF.map(([a, b]) => `<li><b>${a}:</b> ${b}</li>`).join('')}</ul>`)}
      <footer><b>Cómo se mide:</b> cada tramo va de una fecha a otra de la ficha del cliente, en ${U}${+P.diasHabiles ? ' (lunes a viernes, sin feriados)' : ''}, descontando los días que se esperó al cliente. Mediana = caso del medio; % en meta = casos terminados dentro de la meta. Los casos abiertos se cuentan hasta hoy. "Pocos casos" = menos de ${MIN_CASOS} terminados. Generado por ${esc(S.actor || '')} desde el CRM de Contratos y Cobranzas.</footer>
      </body></html>`;
    const w = window.open('', '_blank'); if (!w) return toast('Permite las ventanas emergentes para generar el informe');
    w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 500);
  }

  /* ---- Datos completos: qué datos obligatorios faltan, quién debe llenarlos y cuánto lleva cada persona ----
     Siempre: DNI, banco, ejecutivo de banco y fecha en que el banco recibe el caso.
     Contratos (en orden): notaría + llegada, abogado + asignación, firma del cliente, firma del representante legal.
       Son obligatorios cuando Contratos ya culminó o cuando ya se registró un paso posterior.
     Motivo de demora: cuando el caso pasó su meta de tiempo en el banco o la notaría. */
  const REQ_GEN = ['dni', 'banco', 'ejecBanco', 'fRecibeBanco'];
  const REQ_CON = [['con_notaria', 'con_fLlegaNotaria'], ['con_abogado', 'con_fAsignaAbogado'], ['con_fFirmaCliente'], ['con_fFirmaRL']];
  let FALT = new Map();
  function faltantes(o, d) {
    if (FALT.has(o.id)) return FALT.get(o.id);
    d = d || D.get(o.id); const req = [];
    if (d) {
      const quien = (k) => (k.startsWith('con_') ? d.owner.con : d.owner.cob) || 'Sin asignar';
      const add = (k, por) => req.push({ k, l: CRM.FIELD_LABEL[k] || k, quien: quien(k), por, ok: filled(o[k]) });
      REQ_GEN.forEach(k => add(k, 'Dato básico del cliente'));
      const conHecho = !!(d.done && d.done.con);
      REQ_CON.forEach((grp, i) => { const despues = REQ_CON.slice(i + 1).flat().some(k => filled(o[k])); if (conHecho || despues) grp.forEach(k => add(k, conHecho ? 'Contratos ya culminó' : 'Ya se registró un paso posterior')); });
      const CLR = ['con_clEnvComercial', 'con_clDevComercial', 'con_clEnvBanco', 'fin_fDesembolso', 'con_fIngresoNotariaDesemb'];
      CLR.forEach((k, i) => { if (CLR.slice(i + 1).some(x => filled(o[x])) && !(k === 'fin_fDesembolso')) add(k, 'Ya se registró un paso posterior de la cláusula'); });
      if (['ban', 'not', 'abo'].some(k => tramo(o, k).sem === 'rojo')) add('con_motivoDemora', 'El caso pasó su meta de tiempo');
    }
    req.forEach(x => { const I = infoDe(o, x.k); if (!x.ok && I && I.tipo === 'noUbicada') { x.ok = true; x.nu = true; } });
    const r = { req, out: req.filter(x => !x.ok) }; FALT.set(o.id, r); return r;
  }
  // % de datos completos por persona (y del área) sobre los datos que le toca llenar
  function calidadDatos() {
    const per = new Map(), add = (n) => { if (!per.has(n)) per.set(n, { name: n, req: 0, ok: 0, items: [] }); return per.get(n); };
    S.users.filter(u => STAGE[u.stage] && u.stage !== JEFATURA).forEach(u => add(u.name));
    let req = 0, ok = 0;
    rows().forEach(r => faltantes(r.o, r.d).req.forEach(x => { const p = add(x.quien); p.req++; req++; if (x.ok) { p.ok++; ok++; } else p.items.push({ o: r.o, ...x }); }));
    const filas = [...per.values()].map(p => ({ ...p, pct: p.req ? Math.round(p.ok * 100 / p.req) : null }));
    filas.sort((a, b) => (a.name === 'Sin asignar') - (b.name === 'Sin asignar') || (b.pct ?? -1) - (a.pct ?? -1));
    return { filas, req, ok, pct: req ? Math.round(ok * 100 / req) : null };
  }
  const pctDatosBadge = (p) => p == null ? '<span class="muted">—</span>' : `<span class="badge ${p >= 95 ? 'verde' : p >= 80 ? 'amar' : 'rojo'}">${p}%</span>`;
  const medalla = (p) => p && p.req && p.pct === 100 ? '<span class="medal" title="Todos sus datos obligatorios están completos">Datos al día</span>' : '';
  // Mi día: lo que le falta completar a quien está trabajando
  function faltaHtml() {
    const Q = calidadDatos(), yo = Q.filas.find(f => f.name === S.actor);
    if (isJefe()) {
      const CR = comprobantesRepetidos();
      const crHtml = CR.length ? `<h2 class="sec">Comprobantes de pago repetidos <span class="badge rojo plain">${CR.length}</span></h2><div class="card"><div class="card-b">${CR.slice(0, 8).map(L => `<div class="agrow"><div><b>Operación N° ${esc(L[0].p.operacion)}</b> · ${money(L[0].p.monto)} <span class="small muted">${esc(L[0].p.entidad || '')}</span><div class="small">${L.map(x => `<a href="#/cliente/${x.o.id}">${esc(x.o.cliente)}</a> (${esc(x.p.fecha || '')})`).join(' · ')}</div></div></div>`).join('')}</div></div>` : '';
      const NU = noUbicados();
      const nuHtml = NU.length ? `<h2 class="sec">Datos que el equipo no encontró <span class="badge amar plain">${NU.length}</span></h2><div class="card"><div class="card-b">${NU.slice(0, 10).map(x => `<div class="agrow"><div><a href="#/cliente/${x.o.id}"><b>${esc(x.o.cliente)}</b></a> · ${esc(x.l)}<div class="small muted">${esc(x.v.por || '')}: "${esc(x.v.nota || '')}"</div></div><button class="btn sm" data-act="completar" data-op="${x.o.id}" data-k="${x.k}">Decidir ›</button></div>`).join('')}</div></div>` : '';
      const pend = Q.filas.filter(f => f.items.length);
      return `<h2 class="sec">Datos completos del equipo ${pctDatosBadge(Q.pct)}</h2><div class="card"><div class="card-b">${pend.length ? pend.slice(0, 8).map(f => `<div class="agrow"><div><b>${esc(f.name)}</b> ${pctDatosBadge(f.pct)}<div class="small muted">Le faltan ${f.items.length} dato${f.items.length > 1 ? 's' : ''}: ${esc([...new Set(f.items.map(x => x.l))].slice(0, 3).join(', '))}${f.items.length > 3 ? '…' : ''}</div></div>${f.name !== 'Sin asignar' ? `<a class="btn sm" href="#/usuarios">Ver equipo ›</a>` : ''}</div>`).join('') : '<div class="empty">Todo el equipo tiene sus datos al día.</div>'}</div></div>` + nuHtml + crHtml;
    }
    if (!yo || !yo.req) return '';
    const porCli = new Map(); yo.items.forEach(x => { if (!porCli.has(x.o.id)) porCli.set(x.o.id, { o: x.o, L: [] }); porCli.get(x.o.id).L.push(x); });
    const L = [...porCli.values()];
    return `<h2 class="sec">Te falta completar ${pctDatosBadge(yo.pct)} ${medalla(yo)} <button type="button" class="btn sm am-btn" data-act="ayuda-datos">¿No tienes un dato?</button></h2><div class="card"><div class="card-b">${L.length ? L.slice(0, 8).map(c => `<div class="agrow"><div><a href="#/cliente/${c.o.id}"><b>${esc(c.o.cliente)}</b></a> <span class="small muted">${esc(c.o.proyecto || '')} ${esc(c.o.unidad || '')}</span><div class="small">${c.L.map(x => `<span class="falta-chip" title="${esc(x.por)}">${esc(x.l)}</span>`).join(' ')}</div></div><button class="btn sm pri" data-act="completar" data-op="${c.o.id}" data-k="${c.L[0].k}">Completar ›</button></div>`).join('') + (L.length > 8 ? `<p class="small muted" style="margin:6px 0 0">Y ${L.length - 8} clientes más.</p>` : '') : '<div class="empty">¡Tienes todos tus datos completos! Sigue así.</div>'}</div></div>`;
  }
  // Equipo: % de datos completos de cada persona
  function equipoDatosHtml() {
    const Q = calidadDatos(); if (!Q.req) return '';
    return `<div class="card" style="margin-bottom:16px"><div class="card-h"><h2>Datos completos</h2><span class="small muted">Área: ${pctDatosBadge(Q.pct)} · ${Q.ok} de ${Q.req} datos obligatorios</span></div><div class="ops-tw">${tbl('rg-datos', [
      { h: 'Persona', s: f => f.name, f: f => f.name === 'Sin asignar' ? '<i class="muted">Sin responsable</i>' : `<b>${esc(f.name)}</b> ${medalla(f)}` },
      { h: 'Datos completos', s: f => f.pct ?? -1, f: f => f.pct == null ? '<span class="muted">Sin datos obligatorios aún</span>' : `<div class="dc-bar"><i style="width:${f.pct}%;background:var(--${f.pct >= 95 ? 'verde' : f.pct >= 80 ? 'amar' : 'rojo'})"></i></div>${pctDatosBadge(f.pct)} <span class="small muted">${f.ok} de ${f.req}</span>` },
      { h: 'Faltan', cls: 'r', s: f => f.items.length, f: f => f.items.length ? `<b>${f.items.length}</b>` : '<span class="muted">0</span>' },
      { h: 'Lo que más falta', f: f => { const c = {}; f.items.forEach(x => c[x.l] = (c[x.l] || 0) + 1); const t = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 2); return t.length ? t.map(([l, n]) => `${esc(l)} <span class="muted">(${n})</span>`).join(' · ') : '<span class="muted">—</span>'; } }], Q.filas, 'Sin datos.')}</div>
      <p class="small muted" style="margin:8px 16px 12px">Son obligatorios: DNI, banco, ejecutivo de banco y fecha en que el banco recibe el caso; en Contratos, notaría, abogado y sus fechas, y las firmas, cuando ya corresponde; y el motivo de demora cuando el caso pasó su meta.</p></div>`;
  }
  // al pasar de etapa con datos vacíos: avisa y lleva a completarlos
  function avisoAvance(antes) {
    if (!antes || !S.actor) return;
    const idx = (e) => e === 'cerrado' ? 99 : STAGES.findIndex(s => s.key === e);
    const sub = S.ops.map(o => { const a = antes.get(o.id), d = D.get(o.id); return a && d && idx(d.etapa) > idx(a.etapa) ? { o, d, F: faltantes(o, d).out } : null; }).filter(x => x && x.F.length)[0];
    if (!sub) return;
    const { o, d, F } = sub;
    modal({ title: 'Faltan datos obligatorios', ok: 'Completar ahora', cancel: 'Después',
      body: `<p style="margin-top:0"><b>${esc(o.cliente)}</b> pasó a <b>${d.etapa === 'cerrado' ? 'Cerrado' : STAGE[d.etapa].name}</b>, pero le faltan estos datos:</p><ul>${F.map(x => `<li><b>${esc(x.l)}</b> <span class="small muted">· ${esc(x.por)}${x.quien && x.quien !== 'Sin asignar' ? ' · le toca a ' + esc(x.quien) : ''}</span></li>`).join('')}</ul><p class="small muted">Sin estos datos el caso no se puede medir en Tiempos y productividad.</p>`,
      onOk: () => { setTimeout(() => irAlDato(o.id, F[0].k), 50); } });
  }
  // abre la ficha del cliente y lleva el cursor al dato
  function irAlDato(id, k) {
    const go = () => { const L = $$(`#view [data-fk="${k}"]`), f = L[L.length - 1]; if (!f) return;
      let p = f.parentElement; while (p) { if (p.tagName === 'DETAILS') p.open = true; p = p.parentElement; }
      f.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => { f.focus({ preventScroll: true }); const lb = f.closest('.f'); if (lb) { lb.classList.add('resalta'); setTimeout(() => lb.classList.remove('resalta'), 2500); } }, 350); };
    if (location.hash !== '#/cliente/' + id) { location.hash = '#/cliente/' + id; setTimeout(go, 250); } else go();
  }

  /* ---- "No lo encuentro": dato aproximado (estimado) o no ubicado, con ayuda memoria de dónde buscar ---- */
  const DONDE = {
    fRecibeBanco: 'Correo enviado al ejecutivo de banco con el expediente (bandeja Enviados) o el WhatsApp con el banco.',
    ejecBanco: 'Carta de aprobación del banco o la firma del correo del banco.', banco: 'Carta de aprobación del banco o el estado de cuenta de Evolta.',
    dni: 'Estado de cuenta de Evolta, la minuta o la ficha de venta.',
    cob_fInicio: 'Estado de cuenta de Evolta: fecha del primer pago de la inicial.', cob_fCulm: 'Estado de cuenta de Evolta: fecha del último pago de la inicial.',
    con_fAsignacion: 'Correo o mensaje en que se te asignó el expediente.', con_fValidacion: 'Correo en que se validó el expediente.',
    con_notaria: 'Correo del banco o de la notaría, o el kardex.', con_fLlegaNotaria: 'Correo del banco enviando el expediente a notaría, o el cargo de notaría.',
    con_abogado: 'Correo o WhatsApp de la notaría, o el kardex.', con_fAsignaAbogado: 'Correo o WhatsApp de la notaría donde aparece el abogado.',
    con_fFirmaCliente: 'Minuta firmada, kardex o confirmación de la notaría.', con_fFirmaRL: 'Minuta firmada por el representante, o la notaría.',
    con_clEnvComercial: 'Correo enviado a comercial con la cláusula (bandeja Enviados).', con_clDevComercial: 'Correo de comercial devolviendo la cláusula firmada.',
    con_clEnvBanco: 'Correo enviado al banco con la cláusula.', con_clObsLevantada: 'Correo del banco aceptando la cláusula corregida.',
    fin_fDesembolso: 'Constancia o correo del banco, estado de cuenta de Evolta, o pregúntale a Finanzas.', con_fIngresoNotariaDesemb: 'Cargo de entrega del file a la notaría.',
    con_motivoDemora: 'Piensa en qué detuvo el caso más tiempo: un documento del cliente, el banco, la notaría, una firma…'
  };
  FIELD_LABEL.dato_marca = 'Dato';
  const FUENTES = ['Correo', 'Estado de cuenta de Evolta', 'Minuta / kardex / notaría', 'WhatsApp o llamada', 'Lo indicó la jefatura', 'Otro'];
  const infoDe = (o, k) => (o && o.fechaInfo && o.fechaInfo[k]) || null;
  function setInfo(id, k, v) {
    const o = getOp(id); if (!o) return; const fi = { ...(o.fechaInfo || {}) };
    if (v) fi[k] = v; else delete fi[k];
    o.fechaInfo = fi; (pendingOps[id] = pendingOps[id] || {}).fechaInfo = fi;
    const lbl = (Object.values(FIELDS).flat().find(f => f.k === k) || {}).l || k;
    S.log.push({ ts: Date.now(), usuario: S.actor, opId: id, etapa: k.includes('_') ? k.split('_')[0] : 'gen', campo: 'dato_marca', antes: '', despues: `${lbl}: ` + (v ? (v.tipo === 'estimada' ? 'dato estimado (fuente: ' + (v.fuente || '') + ')' : 'no ubicado — ' + (v.nota || '')) : 'se quitó la marca') });
    commit();
  }
  function ayudaDatos() {
    const filas = [['Fechas de pago, inicio o fin de la cobranza', 'Estado de cuenta de Evolta'], ['Envíos al banco, a comercial o a notaría', 'Tus correos enviados (busca por nombre o DNI)'],
      ['Firmas del cliente o del representante', 'Minuta firmada, kardex o la notaría'], ['Notaría, abogado y su fecha', 'Correo o WhatsApp de la notaría'], ['Desembolso', 'Constancia del banco, Evolta o Finanzas'], ['Banco y ejecutivo', 'Carta de aprobación del banco']];
    modal({ title: '¿No tienes un dato? Ayuda memoria', ok: 'Entendido', cancel: '', body: `<ol class="am-pasos"><li><b>Búscalo</b> donde suele estar:</li></ol>
      <table class="am-t">${filas.map(([a, b]) => `<tr><td>${a}</td><td><b>${b}</b></td></tr>`).join('')}</table>
      <ol class="am-pasos" start="2"><li><b>¿Tienes un dato aproximado?</b> Toca <b>No lo encuentro</b> junto al campo → <b>"Tengo un dato aproximado"</b>, ponlo y elige de dónde salió. Queda marcado como <em class="est">~ estimado</em>.</li>
        <li><b>¿No hay ninguna pista?</b> Toca <b>No lo encuentro</b> → <b>"No lo encuentro"</b> y escribe dónde buscaste. Ya no te cuenta como vacío y le llega a la jefatura para que decida.</li></ol>
      <p class="ev-falta" style="margin:10px 0 0">✋ Nunca inventes un dato. Es mejor marcarlo como estimado o "no lo encuentro": así los reportes siguen siendo confiables.</p>` });
  }
  function datoNoEncontrado(id, k) {
    const o = getOp(id), f = Object.values(FIELDS).flat().find(x => x.k === k); if (!o || !f) return;
    const I = infoDe(o, k), v = o[k] ?? '';
    const inp = f.t === 'date' ? `<input type="date" id="nf-val" value="${esc(v)}">` : f.t === 'select' ? `<select id="nf-val"><option value=""></option>${f.o.map(x => `<option ${v === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : `<input id="nf-val" value="${esc(v)}" placeholder="Escribe lo que sepas">`;
    modal({ title: `No encuentro: ${f.l}`, ok: 'Guardar', body: `<p class="am-donde"><b>Dónde buscarlo:</b> ${esc(DONDE[k] || 'Tus correos, el estado de cuenta de Evolta o pregúntale a quien lo sepa (comercial, banco o notaría).')}</p>
      <label class="nf-op"><input type="radio" name="nf" value="estimada" ${!I || I.tipo === 'estimada' ? 'checked' : ''}> <b>Tengo un dato aproximado</b></label>
      <div class="nf-box form"><label>${f.t === 'date' ? 'Fecha aproximada' : 'Dato'}${inp}</label><label>¿De dónde sale?<select id="nf-fuente">${FUENTES.map(x => `<option ${I && I.fuente === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
      <label class="nf-op"><input type="radio" name="nf" value="noUbicada" ${I && I.tipo === 'noUbicada' ? 'checked' : ''}> <b>No lo encuentro</b> <span class="small muted">(le llega a la jefatura para que decida)</span></label>
      <div class="nf-box form"><label>¿Dónde buscaste?<textarea id="nf-nota" rows="2" placeholder="Ej.: revisé correos y Evolta; pregunté a comercial">${esc(I && I.nota || '')}</textarea></label></div>
      ${I ? `<p class="small muted" style="margin:8px 0 0">Marcado por ${esc(I.por || '')} el ${fdate(iso(new Date(I.ts)))}. <button type="button" class="btn sm" data-act="nf-quitar" data-op="${id}" data-k="${k}" data-close>Quitar la marca</button></p>` : ''}`,
      onOk: (dlg) => {
        const tipo = dlg.querySelector('[name=nf]:checked').value;
        if (tipo === 'estimada') { const val = dlg.querySelector('#nf-val').value.trim(); if (!val) { toast('Escribe el dato aproximado'); return false; }
          ui.nfSet = true; try { setField(id, k, val); } finally { ui.nfSet = false; } setInfo(id, k, { tipo, fuente: dlg.querySelector('#nf-fuente').value, por: S.actor, ts: Date.now() }); toast('Guardado como dato estimado ~'); }
        else { const nota = dlg.querySelector('#nf-nota').value.trim(); if (!nota) { toast('Escribe dónde buscaste'); return false; }
          setInfo(id, k, { tipo, nota, por: S.actor, ts: Date.now() }); toast('Marcado como no ubicado: la jefatura lo verá'); }
        refreshFicha(id);
      } });
  }
  // lista para la jefatura: datos que el equipo no encontró
  const noUbicados = () => S.ops.flatMap(o => Object.entries(o.fechaInfo || {}).filter(([k, v]) => v && v.tipo === 'noUbicada' && !filled(o[k])).map(([k, v]) => ({ o, k, v, l: (Object.values(FIELDS).flat().find(f => f.k === k) || {}).l || k })));

  /* ---- Ciclo completo de la venta: de la venta al desembolso y la inscripción, hito por hito ---- */
  const CICLO = [
    { k: 'base', l: 'Ingreso de la venta', f: o => fechaBase(o) }, { k: 'fRecibeBanco', l: 'Banco recibe el caso' }, { k: 'con_fLlegaNotaria', l: 'Llega a notaría' },
    { k: 'con_fFirmaCliente', l: 'Firma del cliente' }, { k: 'con_fFirmaRL', l: 'Firma del representante legal' }, { k: 'fin_fDesembolso', l: 'Desembolso' }, { k: 'for_fInscripcion', l: 'Inscripción SUNARP' }];
  const CICLO_COL = ['#2c6db4', '#b86e12', '#7448b0', '#be3f76', '#37474f', '#1c8658'];
  const hitoF = (o, h) => (h.f ? h.f(o) : o[h.k]) || '';
  // tramos entre hitos consecutivos de un cliente (solo si ambas fechas existen y están en orden)
  function cicloTramos(o) {
    return CICLO.slice(0, -1).map((h, i) => { const a = hitoF(o, h), b = hitoF(o, CICLO[i + 1]); return { i, de: h.l, a: CICLO[i + 1].l, dias: a && b && b >= a ? diasEntre(pd(a), pd(b)) : null }; });
  }
  function cicloHtml(o) {
    const U = unidadDias(), T = cicloTramos(o), F = CICLO.map(h => hitoF(o, h));
    const ult = F.map((f, i) => f ? i : -1).filter(i => i >= 0).pop();
    if (ult == null || ult < 0) return '';
    const base = F[0], fin = F[5], total = base && fin && fin >= base ? diasEntre(pd(base), pd(fin)) : null, lleva = base && !fin ? diasEntre(pd(base), today()) : null;
    return `<details class="card ciclo"><summary class="card-h"><h2>Ciclo de la venta <span class="small muted" style="font-weight:400">· ver las fechas</span></h2><span class="small muted">${total != null ? `Venta → desembolso: <b>${total} ${U}</b>` : lleva != null ? `Lleva <b>${lleva} ${U}</b> desde la venta, sin desembolso aún` : ''}</span></summary>
      <div class="ciclo-tl">${CICLO.map((h, i) => `<div class="ch ${F[i] ? 'ok' : ''}"><i style="--cc:${CICLO_COL[Math.min(i, CICLO_COL.length - 1)]}"></i><b>${esc(h.l)}</b><span>${F[i] ? fdate(F[i]) : 'pendiente'}</span></div>${i < CICLO.length - 1 ? `<div class="cs">${T[i].dias != null ? `<em>${T[i].dias} d</em>` : F[i] && !F[i + 1] && i === ult ? `<em class="cur">${diasEntre(pd(F[i]), today())} d…</em>` : '<em class="na">—</em>'}</div>` : ''}`).join('')}</div></details>`;
  }
  function cicloResumen(base) {
    const B = base || tpBase(), segs = CICLO.slice(0, -1).map((h, i) => { const L = B.map(o => cicloTramos(o)[i].dias).filter(x => x != null); return { i, de: h.l, a: CICLO[i + 1].l, med: mediana(L), n: L.length }; });
    const tot = (j) => { const L = B.map(o => { const a = hitoF(o, CICLO[0]), b = hitoF(o, CICLO[j]); return a && b && b >= a ? diasEntre(pd(a), pd(b)) : null; }).filter(x => x != null); return { med: mediana(L), n: L.length }; };
    const suma = segs.reduce((t, s) => t + (s.med || 0), 0);
    return { segs, suma, desemb: tot(5), insc: tot(6) };
  }
  function cicloCard(base) {
    const C = cicloResumen(base), U = unidadDias(); if (!C.segs.some(s => s.n)) return '';
    return `<div class="card tp-card"><div class="card-h"><h2>Ciclo completo de la venta</h2><span class="small muted">Mediana de cada tramo, de la venta a la inscripción (${U})</span></div><div class="card-b">
      <div class="ciclo-kp"><div><b>${C.desemb.med ?? '—'}</b><span>${U} de la venta al desembolso <small>(${C.desemb.n} casos)</small></span></div><div><b>${C.insc.med ?? '—'}</b><span>${U} de la venta a la inscripción <small>(${C.insc.n} casos)</small></span></div><div><b>${C.suma}</b><span>${U} sumando la mediana de cada tramo</span></div></div>
      <div class="ciclo-bar">${C.segs.filter(s => s.med).map(s => `<i style="flex:${s.med};background:${CICLO_COL[s.i]}" title="${esc(s.de)} → ${esc(s.a)}: ${s.med} ${U}">${s.med}</i>`).join('')}</div>
      <table class="ciclo-t"><thead><tr><th></th><th>Tramo</th><th class="r">Mediana</th><th class="r">% del ciclo</th><th class="r">Casos</th></tr></thead><tbody>${C.segs.map(s => `<tr><td><span class="sw" style="background:${CICLO_COL[s.i]}"></span></td><td>${esc(s.de)} → ${esc(s.a)}</td><td class="r"><b>${s.med ?? '—'}</b></td><td class="r">${s.med && C.suma ? Math.round(s.med * 100 / C.suma) + '%' : '—'}</td><td class="r">${s.n}</td></tr>`).join('')}</tbody></table>
      ${C.suma ? (() => { const m = [...C.segs].sort((a, b) => (b.med || 0) - (a.med || 0))[0]; return `<p class="small" style="margin:8px 0 0">El tramo más largo es <b>${esc(m.de)} → ${esc(m.a)}</b>: ${Math.round(m.med * 100 / C.suma)}% del ciclo. Ahí está la mayor oportunidad de acortar el tiempo total.</p>`; })() : ''}</div></div>`;
  }
  /* ---- Carga del equipo: cuántos casos abiertos tiene cada persona (interna y externa) frente al promedio ---- */
  function cargaDatos() {
    const abiertos = rows().filter(r => r.d.etapa !== 'cerrado'), tope = S.params.topeCarga || 5;
    const per = new Map();
    abiertos.forEach(r => { const n = r.d.responsable || 'Sin asignar', k = n + '|' + r.d.etapa; if (!per.has(k)) per.set(k, { name: n, etapa: r.d.etapa, L: [] }); per.get(k).L.push(r); });
    // quien no tiene casos también aparece (tiene capacidad)
    S.users.filter(u => STAGE[u.stage] && u.stage !== JEFATURA).forEach(u => { const k = u.name + '|' + u.stage; if (!per.has(k)) per.set(k, { name: u.name, etapa: u.stage, L: [] }); });
    const filas = [...per.values()].map(p => ({ ...p, n: p.L.length, inm: p.L.filter(r => r.d.alerta === 'Inmediato').length, acu: p.L.filter(r => r.d.alerta === 'Por acumulación').length }));
    const prom = {}; STAGES.forEach(s => { const F = filas.filter(f => f.etapa === s.key && f.name !== 'Sin asignar'); prom[s.key] = F.length ? F.reduce((t, f) => t + f.n, 0) / F.length : 0; });
    filas.forEach(f => { f.prom = prom[f.etapa]; f.estado = f.name === 'Sin asignar' ? 'sin' : f.n > f.prom + tope ? 'alta' : f.n < Math.max(0, f.prom - tope) ? 'baja' : 'ok'; });
    const valMed = new Map(tpGrupos('val', rows(true).map(r => r.o)).map(g => [g.ks[0], g.s]));
    filas.forEach(f => { if (f.etapa === 'con') f.tiempo = valMed.get(f.name) || null; });
    filas.sort((a, b) => STAGES.findIndex(s => s.key === a.etapa) - STAGES.findIndex(s => s.key === b.etapa) || (a.name === 'Sin asignar') - (b.name === 'Sin asignar') || b.n - a.n);
    const ext = (k) => tpGrupos(k, rows(true).map(r => r.o)).filter(g => g.s.curso).sort((a, b) => b.s.curso - a.s.curso);
    return { filas, abiertos, tope, ban: ext('ban'), not: ext('abo') };
  }
  function vCarga() {
    const C = cargaDatos(), U = unidadDias(), mx = Math.max(1, ...C.filas.map(f => f.n));
    const est = { alta: '<span class="badge rojo">Sobrecargado</span>', baja: '<span class="badge verde">Con capacidad</span>', ok: '<span class="badge plain gris">Normal</span>', sin: '<span class="badge amar">Por asignar</span>' };
    const kpi = (n, l, c) => `<div class="kpi"><div class="n ${c || ''}">${n}</div><div class="small muted">${l}</div></div>`;
    const sinAsig = C.filas.filter(f => f.name === 'Sin asignar').reduce((t, f) => t + f.n, 0), altas = C.filas.filter(f => f.estado === 'alta');
    const cols = [{ h: 'Persona', s: f => f.name, f: f => f.name === 'Sin asignar' ? '<i class="muted">Sin asignar</i>' : `<b>${esc(f.name)}</b>` }, { h: 'Etapa', s: f => f.etapa, f: f => sbadge(f.etapa) },
      { h: 'Casos a cargo', s: f => f.n, f: f => `<div class="cg-bar"><i class="r" style="width:${f.inm * 100 / mx}%"></i><i class="a" style="width:${f.acu * 100 / mx}%"></i><i class="v" style="width:${(f.n - f.inm - f.acu) * 100 / mx}%"></i>${f.name !== 'Sin asignar' && f.prom ? `<u style="left:${Math.min(100, f.prom * 100 / mx)}%" title="Promedio de la etapa: ${f.prom.toFixed(1)}"></u>` : ''}</div><b>${f.n}</b> <span class="small muted">${f.inm ? `· ${f.inm} urgente${f.inm > 1 ? 's' : ''} ` : ''}${f.acu ? `· ${f.acu} por acumulación` : ''}</span>` },
      { h: 'Promedio', cls: 'r', s: f => f.prom, f: f => f.name === 'Sin asignar' ? '' : f.prom.toFixed(1) },
      { h: 'Estado', s: f => f.estado, f: f => est[f.estado] },
      { h: 'Productividad', cls: 'r', s: f => f.tiempo ? f.tiempo.productividad ?? -1 : -1, f: f => f.tiempo ? `${prodBadge(f.tiempo.productividad, metaProd())} <span class="small muted">· ${f.tiempo.eficacia ?? '—'}% × ${f.tiempo.eficiencia ?? '—'}%</span>` : '<span class="muted">—</span>' }];
    const colsExt = (heads) => [...heads.map((h, i) => ({ h, s: g => g.ks[i] || '', f: g => g.ks[i] ? esc(g.ks[i]) : '<span class="muted">(sin registrar)</span>' })),
      { h: 'Casos abiertos', cls: 'r', s: g => g.s.curso, f: g => `<b>${g.s.curso}</b>` }, { h: 'Vencidos', cls: 'r', s: g => g.s.vencidos, f: g => g.s.vencidos ? `<span class="badge rojo">${g.s.vencidos}</span>` : '<span class="muted">0</span>' },
      { h: 'Por vencer', cls: 'r', s: g => g.s.porVencer, f: g => g.s.porVencer ? `<span class="badge amar">${g.s.porVencer}</span>` : '<span class="muted">0</span>' }, { h: 'El más antiguo', cls: 'r', s: g => g.s.viejo, f: g => `${g.s.viejo} ${U}` }];
    return `${pageHead('Carga del equipo', 'Cuántos casos abiertos tiene cada persona, comparado con el promedio de su etapa, y cuántos tienen el banco y la notaría.', `<button class="btn" data-act="carga-excel">Excel</button>`,
      `<b>Sobrecargado</b> = tiene más de ${C.tope} casos por encima del promedio de su etapa; <b>Con capacidad</b> = tiene ${C.tope} o más por debajo (el margen es el "tope de carga" de Configurar). La barra muestra en rojo los casos urgentes, en amarillo los que se acumulan y en verde los que están bajo control; la línea es el promedio de la etapa.`)}
      <div class="kpis ops-kpis">${kpi(C.abiertos.length, 'Casos abiertos')}${kpi(sinAsig, 'Sin responsable asignado', sinAsig ? 'txt-amar' : '')}${kpi(altas.length, 'Personas sobrecargadas', altas.length ? 'txt-rojo' : '')}${kpi(C.ban.reduce((t, g) => t + g.s.curso, 0), 'Casos en el banco')}${kpi(C.not.reduce((t, g) => t + g.s.curso, 0), 'Casos en notaría')}</div>
      ${altas.length ? `<div class="ev-falta tp-avisos"><b>Sugerencia:</b> ${altas.map(f => { const lib = C.filas.filter(x => x.etapa === f.etapa && x.estado === 'baja')[0]; return `${esc(f.name)} tiene ${f.n} casos (promedio ${f.prom.toFixed(0)})${lib ? `; ${esc(lib.name)} tiene capacidad (${lib.n})` : ''}`; }).join(' · ')}. Puedes repartir con <b>Tomar y repartir</b>.</div>` : ''}
      ${(() => { const Dn = dineroAsistentes(); if (!Dn.filas.length) return '';
        return `<div class="card tp-card"><div class="card-h"><h2>Dinero por cobrar y cobrado, por asistente</h2><span class="small muted">${Dn.hay ? `${Dn.nCargas} cargas de Evolta · última: ${fdate(Dn.ultFecha)}` : 'Aún no hay cargas de Evolta'}</span></div><div class="ops-tw">${tbl('cg-din', [
          { h: 'Asistente de Cobranzas', f: x => esc(x.n), s: x => x.n }, { h: 'Casos con saldo', cls: 'r', f: x => x.casos, s: x => x.casos }, { h: 'Por cobrar', cls: 'r', f: x => `<b>${money(x.cartera)}</b>`, s: x => x.cartera },
          { h: 'Cobrado en la última carga', cls: 'r', f: x => Dn.hay ? money(x.ultima) : '—', s: x => x.ultima }, { h: 'Cobrado en las últimas 4 cargas', cls: 'r', f: x => Dn.hay ? money(x.cuatro) : '—', s: x => x.cuatro },
          { h: '% cobrado', cls: 'r', f: x => x.pct == null ? '—' : x.pct + ' %', s: x => x.pct ?? -1 }], Dn.filas)}</div>
          <p class="small muted" style="margin:8px 16px 12px"><b>Cobrado</b> = cuota inicial que bajó + desembolsos y bonos nuevos que Evolta informó entre una carga y la siguiente, atribuidos al asistente de Cobranzas del cliente. <b>% cobrado</b> = cobrado ÷ (cobrado + por cobrar). Se llena con la actualización semanal desde Evolta.</p></div>`; })()}
      <div class="card tp-card"><div class="card-h"><h2>Equipo interno</h2><span class="small muted">Responsable actual de cada caso abierto</span></div><div class="ops-tw">${tbl('cg-int', cols, C.filas, 'No hay casos abiertos.')}</div></div>
      <div class="card tp-card"><div class="card-h"><h2>Ejecutivos de banco</h2><span class="small muted">Casos que hoy están en el banco (aún no llegan a notaría)</span></div><div class="ops-tw">${tbl('cg-ban', colsExt(['Banco', 'Ejecutivo / asesor']), C.ban, 'No hay casos en el banco con fecha de recepción.')}</div></div>
      <div class="card tp-card"><div class="card-h"><h2>Notarías y abogados</h2><span class="small muted">Casos asignados a un abogado que aún no firma el cliente</span></div><div class="ops-tw">${tbl('cg-not', colsExt(['Notaría', 'Abogado / doctor']), C.not, 'No hay casos en notaría con abogado asignado.')}</div></div>`;
  }
  // dinero por cobrar y cobrado, por asistente de Cobranzas (las cargas semanales de Evolta dejan el historial)
  function dineroAsistentes() {
    const car = carteraPorAsistente(), hist = S.params.evHist || [], ult = hist[hist.length - 1], ult4 = hist.slice(-4), names = new Set([...car.keys(), ...hist.flatMap(h => Object.keys(h.asis || {}))]);
    const f = (h, n) => h && h.asis && h.asis[n] ? h.asis[n].ini + h.asis[n].des : 0;
    return { hay: hist.length > 0, nCargas: hist.length, ultFecha: ult ? ult.f : '', filas: [...names].map(n => { const c = car.get(n) || { casos: 0, total: 0 }, cob4 = ult4.reduce((t, h) => t + f(h, n), 0);
      return { n, casos: c.casos, cartera: Math.round(c.total), ultima: f(ult, n), cuatro: cob4, pct: cob4 + c.total > 0 ? Math.round(cob4 * 100 / (cob4 + c.total)) : null }; }).sort((a, b) => b.cartera - a.cartera) };
  }
  function cargaExcel() {
    const C = cargaDatos(), wb = XLSX.utils.book_new();
    const add = (n, d) => { const ws = XLSX.utils.json_to_sheet(d.length ? d : [{ 'Sin datos': '' }]); ws['!cols'] = Object.keys(d[0] || { x: 1 }).map(h => ({ wch: Math.max(12, h.length + 4) })); XLSX.utils.book_append_sheet(wb, ws, n); };
    add('Equipo interno', C.filas.map(f => ({ Persona: f.name, Etapa: STAGE[f.etapa] ? STAGE[f.etapa].name : f.etapa, 'Casos a cargo': f.n, Urgentes: f.inm, 'Por acumulación': f.acu, 'Promedio de la etapa': Math.round(f.prom * 10) / 10, Estado: { alta: 'Sobrecargado', baja: 'Con capacidad', ok: 'Normal', sin: 'Por asignar' }[f.estado], 'Eficacia % (validación)': f.tiempo ? f.tiempo.eficacia ?? '' : '', 'Eficiencia % (validación)': f.tiempo ? f.tiempo.eficiencia ?? '' : '', 'Productividad % (validación)': f.tiempo ? f.tiempo.productividad ?? '' : '', 'Mediana validación': f.tiempo ? f.tiempo.mediana ?? '' : '' })));
    const ex = (L, h) => L.map(g => ({ ...Object.fromEntries(h.map((x, i) => [x, g.ks[i] || '(sin registrar)'])), 'Casos abiertos': g.s.curso, Vencidos: g.s.vencidos, 'Por vencer': g.s.porVencer, 'El más antiguo (días)': g.s.viejo }));
    add('Dinero por asistente', dineroAsistentes().filas.map(x => ({ 'Asistente de Cobranzas': x.n, 'Casos con saldo': x.casos, 'Por cobrar (S/)': x.cartera, 'Cobrado última carga (S/)': x.ultima, 'Cobrado últimas 4 cargas (S/)': x.cuatro, '% cobrado': x.pct == null ? '' : x.pct }))); add('Ejecutivos de banco', ex(C.ban, ['Banco', 'Ejecutivo'])); add('Notarías y abogados', ex(C.not, ['Notaría', 'Abogado']));
    add('Detalle', C.abiertos.map(r => ({ ID: r.o.id, Cliente: r.o.cliente, Proyecto: r.o.proyecto, Etapa: STAGE[r.d.etapa] ? STAGE[r.d.etapa].name : r.d.etapa, Responsable: r.d.responsable, Alerta: r.d.alerta, Banco: r.o.banco, 'Ejecutivo de banco': r.o.ejecBanco, Notaría: r.o.con_notaria, Abogado: r.o.con_abogado })));
    XLSX.writeFile(wb, `Carga_del_equipo_${iso(today())}.xlsx`); toast('Excel generado');
  }

  /* ---- Resumen de operaciones (administración): lo más importante de cada venta, en pantalla y en Excel ---- */
  // empresa: la del cliente; si no, la configurada para su proyecto (Configurar → Empresa por proyecto); si no, la de la minuta
  const empEnProy = (p) => ((S.params.empresas || {})[p]) || '';
  const empresaDe = (o) => o.empresa || empEnProy(o.proyecto) || (o.minuta && o.minuta.vendedora && o.minuta.vendedora.razon) || '';
  const dirEnProy = (p) => ((S.params.dirProyecto || {})[p]) || '';
  function setDirProyecto(p, v) { if (!p) return; S.params.dirProyecto = { ...(S.params.dirProyecto || {}) }; if (v) S.params.dirProyecto[p] = v; else delete S.params.dirProyecto[p]; save(); }
  function setEmpresaProyecto(p, e) { if (!p) return; S.params.empresas = { ...(S.params.empresas || {}), [p]: e || undefined }; if (!e) delete S.params.empresas[p]; save(); }
  const empresaProy = () => { const m = {}; S.ops.forEach(o => { const e = empresaDe(o); if (e && o.proyecto && !m[o.proyecto]) m[o.proyecto] = e; }); return m; };
  // fecha de la última carga del Reporte de Venta: el pendiente es una foto de ese día, no un dato en vivo
  const evAl = () => { const u = (S.params.evUlt || {}).ventas; return u ? ' (al ' + fdate(u).slice(0, 5) + ')' : ''; };
  // `s: 1` = columna de la vista simple (la completa y el Excel llevan todas)
  const OPS_COLS = [
    { h: 'ID', v: r => r.o.id }, { h: 'Proyecto', v: r => r.o.proyecto, s: 1 }, { h: 'Empresa', v: r => empresaDe(r.o) || r.ep[r.o.proyecto] || '' },
    { h: 'Unidad / Dpto.', v: r => r.o.unidad, s: 1 }, { h: 'Cliente', v: r => r.o.cliente, s: 1 }, { h: 'DNI', v: r => r.o.dni },
    { h: 'Precio de venta', v: r => r.o.precio, t: 'n' }, { h: 'Monto financiamiento', v: r => r.o.montoBanco, t: 'n' }, { h: 'Bonos', v: r => r.o.bono, t: 'n' }, { h: 'Bono verde', v: r => r.o.bonoVerde, t: 'n' }, { h: 'Inicial cobrada', v: r => r.d.cobRecibido, t: 'n' }, { get h() { return 'Cuota inicial pendiente' + evAl(); }, v: r => r.o.cob_porRecibir, t: 'n', s: 1 },
    { h: 'Ejecutivo de ventas', v: r => r.o.vendedor }, { h: 'Jefe de ventas', v: r => r.o.jefeVentas }, { h: 'Banco', v: r => r.o.banco, s: 1 }, { h: 'Ejecutivo de banco', v: r => r.o.ejecBanco },
    { h: 'Ejecutivo recibe el caso', v: r => r.o.fRecibeBanco, t: 'd' }, { h: 'Llega a notaría', v: r => r.o.con_fLlegaNotaria, t: 'd' }, { h: 'Días banco → notaría', v: r => tramo(r.o, 'ban').dias, t: 'i', x: r => tramo(r.o, 'ban') }, { h: 'Notaría', v: r => r.o.con_notaria },
    { h: 'Kardex', v: r => r.o.con_kardexMonto }, { h: 'Abogado a cargo', v: r => r.o.con_abogado }, { h: 'Asignación del abogado', v: r => r.o.con_fAsignaAbogado, t: 'd' },
    { h: 'Días notaría → firma cliente', v: r => tramo(r.o, 'not').dias, t: 'i', x: r => tramo(r.o, 'not') }, { h: 'Días abogado → firma cliente', v: r => tramo(r.o, 'abo').dias, t: 'i', x: r => tramo(r.o, 'abo') },
    { h: 'Firma cliente', v: r => r.o.con_fFirmaCliente, t: 'd' }, { h: 'Firma inmobiliaria', v: r => r.o.con_fFirmaRL, t: 'd' },
    { h: 'Fecha base (ingreso)', v: r => fechaBase(r.o), t: 'd' }, { h: 'Mes de ingreso', v: r => mesTxt(mesDe(fechaBase(r.o))) },
    { h: 'Desembolso programado', v: r => desembolsoProg(r.o), t: 'd' }, { h: 'Fecha de desembolso', v: r => r.o.fin_fDesembolso, t: 'd' },
    { h: 'Desembolso esperado', v: r => r.esp.fecha, t: 'd' }, { h: 'Tipo de fecha', v: r => r.esp.tipo }, { h: 'Mes en que se recibe', v: r => mesTxt(mesDe(r.esp.fecha)), s: 1 },
    { h: 'Monto a recibir (financ. + bonos)', v: r => aRecibir(r.o), t: 'n' }, { h: 'Total por cobrar', v: r => porCobrar(r).total, t: 'n', s: 1 }, { h: 'Comentario', v: r => r.o.observaciones },
    { h: 'Días base → desembolso', v: r => diasDesembolso(r.o).dias, t: 'i', x: r => diasDesembolso(r.o) },
    { h: 'Etapa actual', v: r => r.d.etapa === 'cerrado' ? 'Cerrado' : STAGE[r.d.etapa].name, s: 1 }];
  // fecha comprometida para el desembolso: la última cláusula generada manda; si no, el cronograma de Evolta (saldo a financiar)
  function desembolsoProg(o) {
    const it = o.clausula && o.clausula.pago && (o.clausula.pago.items || []).find(i => /a más tardar el/i.test(i.texto || ''));
    const fc = it && CLAUSULA.isoDeTexto((/a más tardar el (.+? del? \d{4})/i.exec(it.texto) || [])[1]);
    if (fc) return fc;
    const s = o.evolta && (o.evolta.cronograma || []).filter(c => /saldo|financ/i.test(c.concepto) && c.fProg).pop();
    return s ? s.fProg : '';
  }
  // fecha base de la operación: la primera que se registró (ingreso del cliente o inicio de la cobranza)
  const fechaBase = (o) => [o.fechaInicio, o.cob_fInicio].filter(Boolean).sort()[0] || '';
  // días desde la fecha base hasta el desembolso; si aún no hay desembolso, días que van corriendo
  function diasDesembolso(o) {
    const b = fechaBase(o); if (!b) return { dias: null, enCurso: false };
    const fin = o.fin_fDesembolso ? pd(o.fin_fDesembolso) : today();
    return { dias: Math.max(0, diff(fin, pd(b))), enCurso: !o.fin_fDesembolso };
  }
  // días típicos hasta el desembolso: el promedio real si ya hay al menos 3 desembolsados; si no, el de Configurar
  function diasTipicos() {
    const real = S.ops.filter(o => o.fin_fDesembolso && fechaBase(o)).map(o => diasDesembolso(o).dias);
    return real.length >= 3 ? { dias: Math.round(real.reduce((t, x) => t + x, 0) / real.length), fuente: `promedio real de ${real.length} desembolsos` } : { dias: S.params.diasDesemb || 90, fuente: 'valor de Configurar' };
  }
  // cuándo se espera recibir el desembolso: real > programado (cláusula / Evolta) > estimado (fecha base + días típicos)
  // si ya pasó Finanzas (está en Formalización, Postventa o cerrado) el desembolso ya ocurrió aunque no se anotó la fecha
  function desembolsoEsperado(o, tip, d) {
    if (o.fin_fDesembolso) return { fecha: o.fin_fDesembolso, tipo: 'Real' };
    d = d || D.get(o.id);
    if (d && ['for', 'pos', 'cerrado'].includes(d.etapa)) return { fecha: '', tipo: 'Recibido sin fecha' };
    const p = desembolsoProg(o); if (p) return { fecha: p, tipo: 'Programado' };
    const b = fechaBase(o); if (!b) return { fecha: '', tipo: '' };
    const est = iso(CRM.addDays(pd(b), (tip || diasTipicos()).dias)), hoy = iso(today());
    return est < hoy ? { fecha: hoy, tipo: 'Estimado (retrasado)', orig: est } : { fecha: est, tipo: 'Estimado' }; // si la estimación ya pasó, se espera este mes
  }
  const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
  const mesDe = (f) => f ? f.slice(0, 7) : '', mesTxt = (m) => m ? `${MESES_C[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}` : '—';
  const aRecibir = (o) => (Number(o.montoBanco) || 0) + (Number(o.bono) || 0) + (Number(o.bonoVerde) || 0);
  // por cobrar = saldo a financiar + bono (solo si el desembolso aún no llegó) + cuota inicial pendiente
  function porCobrar(r) {
    const o = r.o, rec = r.esp && (r.esp.tipo === 'Real' || r.esp.tipo === 'Recibido sin fecha'), fin0 = Number(o.montoBanco) || 0, bono0 = Number(o.bono) || 0, bv0 = Number(o.bonoVerde) || 0;
    const fin = o.evDesembolsado != null ? Math.max(0, fin0 - Number(o.evDesembolsado)) : rec ? 0 : fin0;      // si Evolta informa lo desembolsado, manda Evolta
    const bono = o.evBonoPagado != null ? Math.max(0, bono0 - Number(o.evBonoPagado)) : rec ? 0 : bono0;
    const verde = fin > 0 || (o.evDesembolsado == null && !rec) ? bv0 : 0;      // el bono verde se recibe junto con el desembolso: si el financiamiento ya llegó, se da por recibido
    const ini = o.evIniPendiente != null ? Number(o.evIniPendiente) : Number(o.cob_porRecibir) || 0;
    return { fin, bono, verde, ini, total: fin + bono + verde + ini, rec: o.evDesembolsado != null ? fin <= 0 : !!rec };
  }
  const opsFilter = () => flt('operaciones', { q: '', emp: '', proy: '', banco: '', etapa: '', mesIng: '', mes: '', vend: '', jefe: '', ejec: '', abog: '', firma: '', vista: 'simple', size: '20', page: 1 });
  // proyección mensual: cuánto se recibirá por desembolsos (financiamiento + bono) en cada mes
  function proyeccion(list) {
    const m = {};
    list.forEach(r => { const k = mesDe(r.esp.fecha); if (!k) return; const x = m[k] = m[k] || { mes: k, n: 0, real: 0, prog: 0, est: 0 };
      x.n++; x[{ Real: 'real', Programado: 'prog' }[r.esp.tipo] || 'est'] += aRecibir(r.o); });
    return Object.values(m).sort((a, b) => a.mes < b.mes ? -1 : 1).map(x => ({ ...x, total: x.real + x.prog + x.est }));
  }
  function proyHtml(list, tip) {
    const P = proyeccion(list), hoy = mesDe(iso(today())), max = Math.max(1, ...P.map(x => x.total));
    const sf = list.filter(r => r.esp.tipo === 'Recibido sin fecha'), ret = list.filter(r => r.esp.tipo === 'Estimado (retrasado)');
    if (!P.length && !sf.length) return '';
    const sig = (n) => { const d = new Date(today()); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); }, totMes = (m) => (P.find(x => x.mes === m) || { total: 0 }).total;
    return `<details class="card proy"><summary class="card-h"><h2>Proyección de ingresos</h2><span class="small">Este mes: <b>${money(totMes(hoy))}</b> · ${mesTxt(sig(1))}: <b>${money(totMes(sig(1)))}</b> · ${mesTxt(sig(2))}: <b>${money(totMes(sig(2)))}</b></span><span class="small muted">ver detalle ▾</span></summary>
      <div class="card-b"><div class="ev-tw"><table class="ev-t"><thead><tr><th>Mes</th><th class="r">Operaciones</th><th class="r">Recibido (real)</th><th class="r">Programado</th><th class="r">Estimado</th><th class="r">Total del mes</th><th></th></tr></thead><tbody>
      ${P.map(x => `<tr class="${x.mes === hoy ? 'proy-hoy' : ''}" data-act="proy-mes" data-mes="${x.mes}" title="Ver las operaciones de este mes"><td><b>${mesTxt(x.mes)}</b>${x.mes === hoy ? ' <span class="badge plain">este mes</span>' : x.mes < hoy && (x.prog || x.est) ? ' <span class="badge rojo plain">atrasado</span>' : ''}</td><td class="r">${x.n}</td><td class="r">${x.real ? money(x.real) : '—'}</td><td class="r">${x.prog ? money(x.prog) : '—'}</td><td class="r">${x.est ? money(x.est) : '—'}</td><td class="r"><b>${money(x.total)}</b></td>
        <td style="min-width:120px"><div class="proy-bar"><span style="width:${x.real / max * 100}%;background:var(--f-verde)"></span><span style="width:${x.prog / max * 100}%;background:var(--accent)"></span><span style="width:${x.est / max * 100}%;background:var(--f-gris)"></span></div></td></tr>`).join('')}
      </tbody></table></div>
      ${sf.length ? `<div class="ev-falta" style="margin-top:10px"><b>${sf.length} operaciones ya pasaron Finanzas</b> (${money(sf.reduce((t, r) => t + aRecibir(r.o), 0))}): se cuentan como recibidas, pero no tienen la <b>fecha de desembolso</b> registrada, por eso no aparecen en ningún mes. Regístrala en Finanzas para que sumen en su mes real.</div>` : ''}
      ${ret.length ? `<p class="small" style="margin:8px 0 0">${ret.length} operaciones ya superaron los ${tip.dias} días estimados sin desembolso: se proyectan en el mes actual.</p>` : ''}
      <p class="small muted">Real: ya desembolsado · Programado: fecha de la cláusula adicional o del cronograma de Evolta · Estimado: fecha de ingreso + ${tip.dias} días (${tip.fuente}). Montos: financiamiento + bono. Toca un mes para ver sus operaciones.</p></div></details>`;
  }
  function opsRows(todosLosMeses) {
    const F = opsFilter(), ep = empresaProy(), tip = diasTipicos();
    return rows().filter(r => match(r, F.q) && (!F.emp || (empresaDe(r.o) || ep[r.o.proyecto] || '') === F.emp) && (!F.proy || r.o.proyecto === F.proy) && (!F.banco || r.o.banco === F.banco) && (!F.etapa || r.d.etapa === F.etapa)
      && (!F.mesIng || mesDe(fechaBase(r.o)) === F.mesIng) && (!F.vend || r.o.vendedor === F.vend) && (!F.jefe || r.o.jefeVentas === F.jefe) && (!F.ejec || r.o.ejecBanco === F.ejec) && (!F.abog || r.o.con_abogado === F.abog)
      && (!F.firma || (F.firma === 'pend' ? !r.o.con_fFirmaCliente : !!r.o.con_fFirmaCliente))).map(r => ({ ...r, ep, esp: desembolsoEsperado(r.o, tip, r.d) }))
      .filter(r => todosLosMeses || !F.mes || mesDe(r.esp.fecha) === F.mes);
  }
  function vOperaciones() {
    const F = opsFilter(), id = 'rg-ops';
    const build = () => {
      const all = opsRows(), size = +F.size || 20, pages = Math.max(1, Math.ceil(all.length / size));
      F.page = Math.min(Math.max(1, F.page || 1), pages);
      // ordenar todo antes de cortar la página, para que el orden no sea solo dentro de la página
      const st = ui.sort[id + '-t'], vis = OPS_COLS.filter(c => F.vista === 'completa' || c.s);
      if (st && vis[st.i]) { const g = vis[st.i].v; all.sort((a, b) => { const x = g(a) ?? '', y = g(b) ?? ''; return (x > y ? 1 : x < y ? -1 : 0) * st.dir; }); }
      const page = all.slice((F.page - 1) * size, F.page * size);
      const cols = vis.map(c => ({ h: c.h, cls: c.t === 'n' || c.t === 'i' ? 'r' : '', s: r => c.v(r) ?? '', f: r => { const v = c.v(r); return !filled(v) ? '<span class="muted">—</span>' : c.t === 'n' ? money(v) : c.t === 'd' ? fdate(v)
        : c.t === 'i' ? (c.x(r).enCurso ? `<span class="muted">${v} en curso</span>` : `<b>${v}</b>`) : c.h === 'Cliente' ? `<a href="#/cliente/${r.o.id}"><b>${esc(v)}</b></a>`
        : c.h === 'Tipo de fecha' ? `<span class="badge plain ${{ Real: 'verde', Programado: '', 'Recibido sin fecha': 'verde' }[v] ?? 'gris'}">${esc(v)}</span>` : esc(v); } }));
      const sum = (fn) => all.reduce((t, r) => t + (Number(fn(r)) || 0), 0);
      const con = all.map(r => diasDesembolso(r.o)).filter(x => x.dias != null && !x.enCurso), prom = con.length ? Math.round(con.reduce((t, x) => t + x.dias, 0) / con.length) : null;
      const kpi = (n, l) => `<div class="kpi"><div class="n">${n}</div><div class="small muted">${l}</div></div>`;
      const pager = `<div class="pager"><span class="small muted">${all.length ? `${(F.page - 1) * size + 1}–${Math.min(F.page * size, all.length)} de ${all.length}` : '0 operaciones'}</span>
        <button class="btn sm" data-act="ops-page" data-p="${F.page - 1}" ${F.page <= 1 ? 'disabled' : ''}>‹ Anterior</button><span class="small">Página <b>${F.page}</b> de ${pages}</span><button class="btn sm" data-act="ops-page" data-p="${F.page + 1}" ${F.page >= pages ? 'disabled' : ''}>Siguiente ›</button></div>`;
      const mesChip = F.mes ? `<div class="small" style="margin-bottom:8px">Mostrando lo que se recibe en <b>${mesTxt(F.mes)}</b> <button class="btn sm" data-act="proy-mes" data-mes="">✕ Quitar</button></div>` : '';
      return `${proyHtml(opsRows(true), diasTipicos())}${mesChip}
        <div class="kpis ops-kpis">${kpi(all.length, 'Operaciones')}${kpi(money(sum(r => aRecibir(r.o))), 'A recibir (financiamiento + bonos)')}${kpi(money(sum(r => r.d.cobRecibido)), 'Inicial cobrada')}${kpi(money(sum(r => porCobrar(r).ini)), 'Cuota inicial pendiente' + evAl())}${kpi('<b>' + money(sum(r => porCobrar(r).total)) + '</b>', 'TOTAL POR COBRAR (lo filtrado)')}${kpi((prom ?? '—') + ' días', 'Promedio ingreso → desembolso')}</div>
        ${pager}<div class="ops-tw ${F.vista === 'completa' ? 'full' : ''}">${tbl(id + '-t', cols, page)}</div>${all.length > size ? pager : ''}`;
    };
    const sel = (k, label, opts, noAll) => `<select data-f="operaciones" data-k="${k}" data-r="${id}">${noAll ? '' : `<option value="">${label}</option>`}${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(F[k]) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const meses = (fn) => [...new Set(S.ops.map(fn).filter(Boolean))].sort().reverse().map(m => [m, mesTxt(m)]);
    const tip = diasTipicos();
    return `${pageHead('Resumen de operaciones', 'Cada venta con su financiamiento, equipo, banco, firmas y cuándo se recibe el desembolso.', `<button class="btn pri" data-act="export-cobro" title="Las columnas de tu formato de cobranza, con lo que tengas filtrado">Excel: formato de cobranza</button> <button class="btn" data-act="export-ops" title="Todas las columnas">Excel completo</button>${can('a_import') ? ' <button class="btn pri" data-act="evolta-sync" title="Sube el Reporte de Venta que bajas de Evolta: actualiza montos sin mover el avance">Actualizar desde Evolta</button> <button class="btn" data-act="importar-excel" title="Subir tu Excel con el formato de cobranza para llenar o actualizar clientes">Cargar desde Excel</button>' : ''}`, '<b>Total por cobrar</b> = saldo a financiar + bonos MiVivienda y bono verde (mientras el banco no desembolse) + cuota inicial pendiente. Usa los filtros (vendedor, jefe de ventas, ejecutivo de banco, abogado, firma, mes) y el total se recalcula. <b>Excel: formato de cobranza</b> baja tus 14 columnas más el total, con lo filtrado. <b>Actualizar desde Evolta</b>: cada lunes baja de Evolta el <i>Reporte de Venta</i> y el de <i>Ingreso por depósito</i> (en CSV) y súbelos juntos; se actualizan los montos, se registran los pagos nuevos y no se mueve el avance. <b>Cargar desde Excel</b> sube ese mismo formato (descárgalo, llénalo y súbelo): el CRM cruza por DNI, te muestra qué cambiaría y recién ahí guarda. Filtra por <b>mes de ingreso</b> (fecha en que se creó el cliente o empezó la cobranza) y por <b>mes en que se recibe</b> el desembolso. La vista simple muestra lo principal; la completa y el Excel traen todas las columnas. Se recibe: la fecha real de desembolso; si no hay, la programada (cláusula o Evolta); si no, la fecha de ingreso + ' + tip.dias + ' días.')}
      ${evActCard()}
      ${(() => { const ep = empresaProy(), emps = [...new Set(S.ops.map(o => empresaDe(o) || ep[o.proyecto]).filter(Boolean))].sort();
          // al elegir empresa, la lista de proyectos muestra solo los de esa empresa
          const proys = uniq(o => o.proyecto).filter(p => !F.emp || S.ops.some(o => o.proyecto === p && (empresaDe(o) || ep[o.proyecto]) === F.emp));
          const extra = ['emp', 'mesIng', 'etapa', 'vend', 'jefe', 'ejec', 'abog', 'firma'].filter(k => F[k]).length;
          return `<div class="filters"><input type="search" placeholder="Buscar cliente, DNI, unidad…" value="${esc(F.q)}" data-f="operaciones" data-k="q" data-r="${id}">${sel('proy', 'Todos los proyectos', proys.map(p => [p, p]))}${sel('banco', 'Todos los bancos', uniq(o => o.banco).map(p => [p, p]))}${sel('mes', 'Se recibe en: todos', meses(o => mesDe(desembolsoEsperado(o, tip).fecha)))}</div>
      <details class="fe-mas" style="margin-bottom:10px" ${extra ? 'open' : ''}><summary>Más filtros y opciones ${extra ? `<span class="badge amar plain">${extra} activo${extra > 1 ? 's' : ''}</span>` : ''}</summary>
        <div class="filters" style="margin-top:8px">${sel('emp', 'Todas las empresas', emps.map(e => [e, e]))}${sel('mesIng', 'Mes de ingreso: todos', meses(o => mesDe(fechaBase(o))))}${sel('etapa', 'Todas las etapas', [...STAGES.map(st => [st.key, st.name]), ['cerrado', 'Cerrado']])}${sel('vend', 'Todos los vendedores', uniq(o => o.vendedor).map(p => [p, p]))}${sel('jefe', 'Todos los jefes de ventas', uniq(o => o.jefeVentas).map(p => [p, p]))}${sel('ejec', 'Todos los ejecutivos de banco', uniq(o => o.ejecBanco).map(p => [p, p]))}${sel('abog', 'Todos los abogados', uniq(o => o.con_abogado).map(p => [p, p]))}${sel('firma', 'Firma del cliente: todas', [['pend', 'Pendiente de firma'], ['ok', 'Ya firmó']])}
          <button class="btn sm" data-act="ops-limpiar" title="Quitar todos los filtros">Limpiar filtros</button></div>
        <div class="filters ops-opts"><span class="small muted">Vista</span>${sel('vista', '', [['simple', 'Simple (lo principal)'], ['completa', 'Completa (todas las columnas)']], true)}<span class="small muted">Mostrar</span>${sel('size', '', [['20', '20 por página'], ['30', '30 por página'], ['50', '50 por página']], true)}</div></details>`; })()}
      ${region(id, build)}`;
  }
  // fecha al mediodía: así el huso horario de Perú no la corre al día anterior al pasar a Excel
  const xlDate = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d, 12); };
  // Excel con las columnas del "formato para datos" de la jefatura + total por cobrar (respeta los filtros)
  function exportCobro() {
    const list = opsRows(), H = ['DEPARTAMENTO', 'CLIENTE', 'DNI', 'SALDO A FINANCIAR', 'BONOS MIVIENDA', 'CUOTA INICIAL PENDIENTE', 'VENDEDOR', 'JEFE DE VENTAS', 'EJECUTIVO DE BANCO', 'COMENTARIO', 'ABOGADO', 'KARDEX', 'FECHA DE FIRMA DEL CLIENTE', 'FECHA DE FIRMA INMOBILIARIA', 'PROYECTO', 'BONO VERDE', 'TOTAL POR COBRAR', 'ESTADO DEL DESEMBOLSO', 'DESEMBOLSO ESPERADO'];
    const num = (v) => filled(v) ? Number(v) : '', fd = (v) => filled(v) ? xlDate(v) : '';
    const body = list.map(r => { const o = r.o, p = porCobrar(r); return [o.unidad || '', o.cliente || '', o.dni || '', num(o.montoBanco), num(o.bono), num(o.cob_porRecibir), o.vendedor || '', o.jefeVentas || '', o.ejecBanco || '', o.observaciones || '', o.con_abogado || '', o.con_kardexMonto ?? '', fd(o.con_fFirmaCliente), fd(o.con_fFirmaRL), o.proyecto || '', num(o.bonoVerde), p.total, p.rec ? 'Ya desembolsado' : 'Por cobrar', fd(r.esp.fecha)]; });
    const suma = (i) => body.reduce((t, x) => t + (Number(x[i]) || 0), 0), tot = H.map(() => ''); tot[1] = 'TOTAL (' + list.length + ' clientes)'; [3, 4, 5, 15, 16].forEach(i => { tot[i] = suma(i); });
    const ws = XLSX.utils.aoa_to_sheet([H, ...body, [], tot], { cellDates: true, dateNF: 'dd/mm/yyyy' });
    ws['!cols'] = [14, 36, 12, 16, 16, 18, 22, 22, 24, 34, 24, 12, 16, 16, 18, 14, 18, 20, 16].map(w => ({ wch: w }));
    const ref = XLSX.utils.decode_range(ws['!ref']);
    for (let r = 1; r <= ref.e.r; r++) [3, 4, 5, 15, 16].forEach(c => { const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (cell && cell.t === 'n') cell.z = '#,##0.00'; });
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: body.length, c: H.length - 1 } }) };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Cobranza'); XLSX.writeFile(wb, `Cobranza_por_cobrar_${iso(today())}.xlsx`, { cellDates: true });
    toast(`Excel con ${list.length} clientes · total por cobrar ${money(suma(16))}`);
  }
  function exportOps() {
    const list = opsRows(), data = list.map(r => { const x = {}; OPS_COLS.forEach(c => { const v = c.v(r); x[c.h] = !filled(v) ? '' : c.t === 'n' || c.t === 'i' ? Number(v) : c.t === 'd' ? xlDate(v) : v; });
      const dd = diasDesembolso(r.o); x['Estado desembolso'] = r.o.fin_fDesembolso ? 'Desembolsado' : dd.dias != null ? 'En curso (días a hoy)' : ''; return x; });
    const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ 'Sin datos': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' });
    ws['!cols'] = [...OPS_COLS.map(c => ({ wch: c.h === 'Cliente' || c.h === 'Empresa' ? 34 : Math.max(12, c.h.length + 2) })), { wch: 22 }];
    const ref = XLSX.utils.decode_range(ws['!ref']); // formato de miles en las columnas de montos
    OPS_COLS.forEach((c, ci) => { if (c.t !== 'n') return; for (let r = 1; r <= ref.e.r; r++) { const cell = ws[XLSX.utils.encode_cell({ r, c: ci })]; if (cell && cell.t === 'n') cell.z = '#,##0.00'; } });
    ws['!autofilter'] = { ref: ws['!ref'] };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Resumen operaciones');
    const tip = diasTipicos(), P = proyeccion(opsRows(true)).map(x => ({ Mes: mesTxt(x.mes), Operaciones: x.n, 'Recibido (real)': x.real, Programado: x.prog, Estimado: x.est, 'Total del mes': x.total }));
    const wp = XLSX.utils.json_to_sheet(P.length ? P : [{ 'Sin datos': '' }]);
    if (P.length) { const rp = XLSX.utils.decode_range(wp['!ref']); for (let r = 1; r <= rp.e.r; r++) for (let c = 2; c <= 5; c++) { const cell = wp[XLSX.utils.encode_cell({ r, c })]; if (cell) cell.z = '#,##0.00'; } }
    XLSX.utils.sheet_add_aoa(wp, [[], [`Real = ya desembolsado · Programado = cláusula adicional o cronograma de Evolta · Estimado = fecha base + ${tip.dias} días (${tip.fuente}). Montos: financiamiento + bono.`]], { origin: -1 });
    wp['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wp, 'Proyección mensual');
    XLSX.writeFile(wb, `Resumen_operaciones_${iso(today())}.xlsx`, { cellDates: true }); toast(`Excel con ${list.length} operaciones`);
  }

  /* ---- Cartas fianza: seguimiento de vencimientos, renovaciones y devoluciones (Finanzas) ---- */
  const esCarta = (o) => o.fin_tipo !== 'No aplica' && o.fin_tipoSolicitud !== 'MINUTA DE LEVANTAMIENTO' && !!(o.fin_nCarta || o.fin_cfMonto || o.fin_fEmision || o.fin_tipoSolicitud === 'CARTA FIANZA');
  // cadena de vencimientos: el primero y luego cada renovación (op.cfRenov guarda { anterior, nuevo, ts, por })
  const vencimientos = (o) => { const R = o.cfRenov || []; return R.length ? [R[0].anterior, ...R.map(r => r.nuevo)].filter(Boolean) : (o.fin_fVenc ? [o.fin_fVenc] : []); };
  const DIAS_AVISO_CF = 15;
  function cfEstado(o) {
    if (o.fin_cfEstado === 'Devuelta') return { k: 'dev', t: 'Devuelta', c: 'verde' };
    if (!o.fin_fVenc) return { k: 'sin', t: 'Sin vencimiento', c: 'gris' };
    const n = diff(pd(o.fin_fVenc), today());
    if (n < 0) return { k: 'venc', t: `Vencida hace ${-n} d`, c: 'rojo', n };
    if (n <= DIAS_AVISO_CF) return { k: 'pronto', t: `Vence en ${n} d`, c: 'amar', n };
    return { k: 'vig', t: (o.cfRenov || []).length ? 'Vigente (renovada)' : 'Vigente', c: '', n };
  }
  const cfFilter = () => flt('cartas', { q: '', emp: '', proy: '', bco: '', est: '', page: 1, size: '20' });
  const CF_COLS = [
    { h: 'Proyecto', v: r => r.o.proyecto }, { h: 'Empresa', v: r => empresaDe(r.o) || r.ep[r.o.proyecto] || '' }, { h: 'Unidad', v: r => r.o.unidad },
    { h: 'Cliente', v: r => r.o.cliente }, { h: 'DNI', v: r => r.o.dni }, { h: 'Monto fianza', v: r => r.o.fin_cfMonto, t: 'n' },
    { h: 'Banco promotor (emite)', v: r => r.o.fin_cfBanco }, { h: 'Banco que financia', v: r => r.o.banco }, { h: 'Carta N°', v: r => r.o.fin_nCarta },
    { h: 'Emisión', v: r => r.o.fin_fEmision, t: 'd' }, { h: 'Vencimiento actual', v: r => r.o.fin_cfEstado === 'Devuelta' ? '' : r.o.fin_fVenc, t: 'd' },
    { h: 'Renovaciones', v: r => Math.max(0, vencimientos(r.o).length - 1) }, { h: 'Estado', v: r => r.st.t }, { h: 'Devolución', v: r => r.o.fin_fDevolucion, t: 'd' }];
  function cfRows() {
    const F = cfFilter(), ep = empresaProy(), ord = { venc: 0, pronto: 1, vig: 2, sin: 3, dev: 4 };
    return rows().filter(r => esCarta(r.o)).map(r => ({ ...r, ep, st: cfEstado(r.o) }))
      .filter(r => match(r, F.q) && (!F.emp || (empresaDe(r.o) || ep[r.o.proyecto]) === F.emp) && (!F.proy || r.o.proyecto === F.proy) && (!F.bco || r.o.fin_cfBanco === F.bco) && (!F.est || r.st.k === F.est))
      .sort((a, b) => ord[a.st.k] - ord[b.st.k] || String(a.o.fin_fVenc || '9').localeCompare(String(b.o.fin_fVenc || '9'))); // lo más urgente arriba
  }
  function vCartas() {
    const F = cfFilter(), id = 'rg-cf';
    const build = () => {
      const all = cfRows(), size = +F.size || 20, pages = Math.max(1, Math.ceil(all.length / size)); F.page = Math.min(Math.max(1, F.page || 1), pages);
      const page = all.slice((F.page - 1) * size, F.page * size), cnt = (k) => all.filter(r => r.st.k === k), sum = (L) => money(L.reduce((t, r) => t + (Number(r.o.fin_cfMonto) || 0), 0));
      const vivas = all.filter(r => r.st.k !== 'dev');
      const kpi = (n, l, k, c) => `<div class="kpi ${F.est === k ? 'on' : ''}" ${k !== undefined ? `data-act="cf-est" data-k="${k}" role="button" tabindex="0"` : ''}><div class="n ${c || ''}">${n}</div><div class="small muted">${l}</div></div>`;
      const cols = [...CF_COLS.map(c => ({ h: c.h, cls: c.t === 'n' ? 'r' : '', s: r => c.v(r) ?? '', f: r => { const v = c.v(r);
        if (c.h === 'Estado') return `<span class="badge ${r.st.c}">${esc(v)}</span>`;
        if (c.h === 'Renovaciones') return v ? `<span title="${esc(vencimientos(r.o).map(fdate).join(' → '))}">${v} · ${vencimientos(r.o).slice(1).map(fdate).join(', ')}</span>` : '<span class="muted">—</span>';
        return !filled(v) ? '<span class="muted">—</span>' : c.t === 'n' ? money(v) : c.t === 'd' ? fdate(v) : c.h === 'Cliente' ? `<a href="#/cliente/${r.o.id}"><b>${esc(v)}</b></a>` : esc(v); } })),
        { h: '', cls: 'nowrap', f: r => r.st.k === 'dev' ? '' : `<button class="btn sm" data-act="fz-op" data-op="${r.o.id}" data-t="renov" title="Descarga la solicitud de renovación en Word">Solicitud</button> <button class="btn sm" data-act="cf-renovar" data-op="${r.o.id}">Renovar</button> <button class="btn sm" data-act="cf-devolver" data-op="${r.o.id}">↩Devuelta</button>` }];
      const pager = `<div class="pager"><span class="small muted">${all.length ? `${(F.page - 1) * size + 1}–${Math.min(F.page * size, all.length)} de ${all.length}` : '0 cartas'}</span><button class="btn sm" data-act="cf-page" data-p="${F.page - 1}" ${F.page <= 1 ? 'disabled' : ''}>‹ Anterior</button><span class="small">Página <b>${F.page}</b> de ${pages}</span><button class="btn sm" data-act="cf-page" data-p="${F.page + 1}" ${F.page >= pages ? 'disabled' : ''}>Siguiente ›</button></div>`;
      return `<div class="kpis ops-kpis">${kpi(vivas.length, `Cartas vigentes · ${sum(vivas)}`, '')}${kpi(cnt('venc').length, 'Vencidas: renovar o devolver ya', 'venc', 'txt-rojo')}${kpi(cnt('pronto').length, `Vencen en ${DIAS_AVISO_CF} días o menos`, 'pronto', 'txt-amar')}${kpi(cnt('dev').length, `Devueltas · ${sum(cnt('dev'))}`, 'dev')}</div>
        ${pager}<div class="ops-tw full cf-tw">${tbl(id + '-t', cols, page, 'No hay cartas fianza con estos filtros.')}</div>${all.length > size ? pager : ''}`;
    };
    const sel = (k, label, opts, noAll) => `<select data-f="cartas" data-k="${k}" data-r="${id}">${noAll ? '' : `<option value="">${label}</option>`}${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(F[k]) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const base = S.ops.filter(esCarta), ep = empresaProy();
    return `${pageHead('Cartas fianza', 'Seguimiento de cada carta: vencimiento, renovaciones y devolución. Lo más urgente aparece primero.', `<button class="btn pri" data-act="fz-abrir">Borrador de fianza</button> <button class="btn" data-act="export-cf">Exportar a Excel</button>`, 'Se listan los clientes con carta fianza (Finanzas). <b>Renovar</b> registra el nuevo vencimiento y guarda el anterior en el historial. <b>Devuelta</b> la marca como devuelta con su fecha y deja de alertar. Toca un recuadro de arriba para filtrar. Los datos de la carta (banco, monto, N°) se llenan en la ficha → Finanzas → Carta Fianza, o cotejando con Evolta.')}
      <div class="filters"><input type="search" placeholder="Buscar cliente, DNI, unidad…" value="${esc(F.q)}" data-f="cartas" data-k="q" data-r="${id}">
        ${sel('est', 'Todos los estados', [['venc', 'Vencidas'], ['pronto', 'Por vencer'], ['vig', 'Vigentes'], ['sin', 'Sin vencimiento'], ['dev', 'Devueltas']])}
        <details class="fe cli-mas" ${F.emp || F.proy || F.bco ? 'open' : ''}><summary>Más filtros</summary><div class="filters" style="margin-top:6px">${sel('emp', 'Todas las empresas', [...new Set(base.map(o => empresaDe(o) || ep[o.proyecto]).filter(Boolean))].sort().map(e => [e, e]))}${sel('proy', 'Todos los proyectos', [...new Set(base.map(o => o.proyecto).filter(Boolean))].sort().map(p => [p, p]))}${sel('bco', 'Todos los bancos promotores', [...new Set(base.map(o => o.fin_cfBanco).filter(Boolean))].sort().map(b => [b, b]))}</div></details>
        ${sel('size', '', [['20', '20 por página'], ['30', '30 por página'], ['50', '50 por página']], true)}</div>
      ${region(id, build)}`;
  }
  function cfRenovar(o) {
    modal({ title: `${o.fin_fVenc ? 'Renovar' : 'Registrar vencimiento de'} carta fianza · ${o.cliente}`, ok: o.fin_fVenc ? 'Registrar renovación' : 'Guardar vencimiento', body: `<p class="small" style="margin-top:0">Carta <b>${esc(o.fin_nCarta || '—')}</b> · vence <b>${fdate(o.fin_fVenc) || 'sin fecha'}</b>${(o.cfRenov || []).length ? ` · renovada ${o.cfRenov.length} vez(es)` : ''}</p>
      <div class="form"><label>${o.fin_fVenc ? 'Nuevo vencimiento' : 'Fecha de vencimiento'}<input type="date" id="cf-nv"></label><label>N° de carta (si cambió con la renovación)<input id="cf-nc" value="${esc(o.fin_nCarta || '')}"></label></div>`,
      onOk: (dlg) => { const nv = dlg.querySelector('#cf-nv').value, nc = dlg.querySelector('#cf-nc').value.trim(); if (!nv) { toast('Elige el nuevo vencimiento'); return false; }
        if (o.fin_fVenc && nv <= o.fin_fVenc) { toast('El nuevo vencimiento debe ser posterior al actual'); return false; }
        if (o.fin_fVenc) { // sin vencimiento previo no es renovación: solo se registra el vencimiento
          const R = [...(o.cfRenov || []), { anterior: o.fin_fVenc, nuevo: nv, ts: Date.now(), por: S.actor }];
          o.cfRenov = R; (pendingOps[o.id] = pendingOps[o.id] || {}).cfRenov = R;
        }
        setField(o.id, 'fin_fVenc', nv); if (nc && nc !== o.fin_nCarta) setField(o.id, 'fin_nCarta', nc); setField(o.id, 'fin_cfEstado', 'Vigente');
        toast(`Renovada hasta el ${fdate(nv)}`); render(true); } });
  }

  /* ---- Borradores de carta fianza (Word): emisión y renovación, para Interbank o BCP ---- */
  const FZ_BANCOS = ['BANCO BBVA PERU', 'BANCO DE CRÉDITO DEL PERÚ', 'BANCO INTERNACIONAL DEL PERÚ S.A.A.-INTERBANK', 'SCOTIABANK PERU S.A.A.', 'BANCO INTERAMERICANO DE FINANZAS (BANBIF)', 'BANCO PICHINCHA', 'BANCO DE LA NACIÓN', 'BANCO GNB PERÚ'];
  const fzBancoNombre = (b) => { const t = String(b || '').toLowerCase(); return /bbva/.test(t) ? FZ_BANCOS[0] : /bcp|cr[eé]dito del/.test(t) ? FZ_BANCOS[1] : /interbank|ibk/.test(t) ? FZ_BANCOS[2] : /scotia/.test(t) ? FZ_BANCOS[3] : /banbif|interamericano/.test(t) ? FZ_BANCOS[4] : /pichincha/.test(t) ? FZ_BANCOS[5] : /naci[oó]n/.test(t) ? FZ_BANCOS[6] : String(b || '').toUpperCase(); };
  const fzEmisorDe = (b) => /bcp|cr[eé]dito del/i.test(b || '') ? 'BCP' : 'IBK';
  const FZ_AYUDA = `<p><b>Interbank · emisión.</b> Se envía: (1) solicitud de carta fianza llenada, (2) pagaré firmado y sellado (no llenado), (3) acuerdo de llenado de pagaré llenado, firmado y sellado (no completar la parte del fiador), (4) modelo de la carta fianza llenado y firmado, y (5) el Word del modelo por correo: los datos deben coincidir con lo firmado.</p>
    <p><b>BCP · emisión.</b> Carta de aprobación, voucher de pago de la cuota inicial, minuta de compraventa, cargo del Anexo C, partida y dirección del proyecto, y el correo de evaluación del BCP. El <b>Anexo C es uno por cada fianza</b>: no se puede juntar varias en un solo formato. La fianza llega en papel valorado: digital por correo, física se recoge en la sede del BCP.</p>
    <p><b>Renovación.</b> Con el banco emisor: Interbank recibe la solicitud de renovación; el BCP pide el Anexo C por cada fianza y devuelve el cargo sellado. Con el banco que financia al cliente (el beneficiario): suele pedir la carta fianza original, una carta del cliente o de la constructora y copia del DNI, y confirma después con el banco emisor. Registra aquí la nueva fecha con "Renovar" cuando la tengas.</p>
    <p><b>PDF:</b> abre el Word y elige "Guardar como PDF".</p>`;
  function fzDatos(op, tipo) {
    const emp = empresaDe(op), E = (CLAUSULA.EMPRESAS.find(e => e.razon === emp) || CLAUSULA.empresaDe({ razon: emp, proyecto: op.proyecto }) || {}), pj = (S.params.fianzaProy || {})[op.proyecto] || {}, m = op.minuta || {};
    const nombres = ((m.compradores || []).filter(c => c.nombre).map(c => c.nombre)), nomOrden = (x) => /,/.test(x || '') ? x.split(',').reverse().map(t => t.trim()).join(' ') : (x || '');
    const benef = fzBancoNombre(op.banco);
    return { tipo, emisor: fzEmisorDe(op.fin_cfBanco), fecha: iso(today()), proyecto: op.proyecto || '', benef, importe: op.fin_cfMonto || op.montoBanco || '',
      plazo: tipo === 'renov' ? '6 meses' : '180 días', nFianza: op.fin_nCarta || '', comprador: (nombres.length ? nombres : [op.cliente]).map(nomOrden).join(' y '),
      inmueble: op.unidad ? `Departamento N° ${op.unidad}` : '', fechaContrato: m.fechaMinuta || '', predio: pj.predio || m.dirLote || '', partida: pj.partida || '',
      ctaRecaudadora: pj.ctaRecaudadora || '', ctaLibre: pj.ctaLibre || '', sectorista: pj.sectorista || '', ctaCrediobra: pj.ctaCrediobra || '', ctaComision: pj.ctaComision || '', ctaEspecial: pj.ctaEspecial || '', fechaMarco: pj.fechaMarco || '',
      empresa: { razon: pj.empresaRazon || E.razon || emp || '', ruc: pj.empresaRuc || E.ruc || '', domicilio: pj.empresaDom || E.domicilio || '', rep: E.rep || '', repCargo: E.repCargo || '' } };
  }
  function fzBuscar() {
    modal({ title: 'Borrador de carta fianza', ok: '', cancel: 'Cerrar', body: `<div class="form"><p class="small muted" style="margin-top:0">Escribe el nombre, DNI o departamento del cliente y elígelo en la lista. Se llenan solos los datos que ya están en el CRM.</p><label>Cliente<input id="fz-q" placeholder="Nombre, DNI, departamento…" autocomplete="off"></label><div id="fz-res"></div></div>` });
    const q = $('#fz-q'), box = $('#fz-res');
    q.oninput = () => { const t = q.value.trim().toLowerCase(); if (t.length < 2) { box.innerHTML = ''; return; }
      const L = S.ops.filter(o => [o.cliente, o.dni, o.unidad, o.id, o.proyecto].join(' ').toLowerCase().includes(t)).slice(0, 8);
      box.innerHTML = L.length ? L.map(o => `<button type="button" class="btn" data-pick="${esc(o.id)}" style="display:block;width:100%;text-align:left;margin-bottom:6px">${esc(o.cliente)} <span class="small muted">· ${esc(o.proyecto || '')} ${esc(o.unidad || '')} · DNI ${esc(o.dni || '—')}</span></button>`).join('') : '<p class="small muted">No encuentro ese cliente.</p>'; };
    box.onclick = (e) => { const b = e.target.closest('[data-pick]'); if (!b) return; const op = getOp(b.dataset.pick); $('#dlg').close(); if (op) setTimeout(() => fzAbrir(op, 'emision'), 50); };
    q.focus();
  }
  function fzAbrir(op, tipo) {
    if (!op) return;
    const d0 = fzDatos(op, tipo), val = (x) => esc(x || ''), E = d0.empresa, f = (id, l, v, ph, ex) => `<label>${l}<input id="fz-${id}" value="${val(v)}" ${ph ? `placeholder="${esc(ph)}"` : ''} ${ex || ''}></label>`;
    modal({ title: `Borrador de carta fianza · ${op.cliente}`, wide: true, ok: '', cancel: 'Cerrar',
      body: `<div class="form fz"><p class="small muted" style="margin-top:0">Elige qué necesitas y toca el Word que quieres. Lo que falta sale con puntos para completar a mano. <b>${esc(op.proyecto || '')} ${esc(op.unidad || '')}</b> · ${esc(op.banco || 'sin banco')}.</p>
        <div class="filters" style="margin-bottom:6px"><label><input type="radio" name="fz-t" value="emision" ${tipo === 'emision' ? 'checked' : ''}> Emisión (fianza nueva)</label> <label><input type="radio" name="fz-t" value="renov" ${tipo === 'renov' ? 'checked' : ''}> Renovación</label>
          <label>Banco que emite <select id="fz-em"><option value="IBK" ${d0.emisor === 'IBK' ? 'selected' : ''}>Interbank</option><option value="BCP" ${d0.emisor === 'BCP' ? 'selected' : ''}>BCP</option></select></label></div>
        <div class="f-grid" style="grid-template-columns:1fr 1fr">${f('benef', 'Banco beneficiario (el que financia al cliente)', d0.benef, '', 'list="fz-bcos"')}${f('importe', 'Importe (S/)', d0.importe, '', 'inputmode="decimal"')}
          ${f('plazo', 'Vencimiento / plazo', d0.plazo, 'Ej.: 180 días')}<span id="fz-nf">${f('nFianza', 'N° de la carta fianza (renovación)', d0.nFianza)}</span>
          ${f('comprador', 'Comprador(es)', d0.comprador)}${f('inmueble', 'Inmueble', d0.inmueble, 'Ej.: Departamento N° 804 y Estacionamiento N° 64')}</div>
        <datalist id="fz-bcos">${FZ_BANCOS.map(b => `<option value="${esc(b)}">`).join('')}</datalist>
        <details class="fe" style="margin-top:8px"><summary>Empresa y proyecto (se recuerdan para el próximo)</summary><div class="f-grid" style="grid-template-columns:1fr 1fr;margin-top:6px">
          ${f('erazon', 'Empresa constructora', E.razon)}${f('eruc', 'RUC', E.ruc)}${f('edom', 'Domicilio fiscal', E.domicilio)}${f('predio', 'Dirección del predio (solo borrador Interbank)', d0.predio)}${f('partida', 'Partida electrónica del predio', d0.partida)}${f('fcontrato', 'Fecha del contrato de compraventa', d0.fechaContrato, '', 'type="date"')}
          ${f('ctarec', 'Cuenta recaudadora (Interbank)', d0.ctaRecaudadora)}${f('ctalibre', 'Cuenta libre / de cargo (Interbank)', d0.ctaLibre)}</div></details>
        <details class="fe" id="fz-bcpd"><summary>Datos solo para el Anexo C del BCP</summary><div class="f-grid" style="grid-template-columns:1fr 1fr;margin-top:6px">
          ${f('sect', 'Sectorista del BCP', d0.sectorista)}${f('ccrio', 'N° de cuenta crediobra', d0.ctaCrediobra)}${f('ccom', 'Cuenta para cargo de la comisión', d0.ctaComision)}${f('cesp', 'Cuenta corriente especial (cuota inicial)', d0.ctaEspecial)}${f('fmarco', 'Fecha del contrato marco con el BCP', d0.fechaMarco, '', 'type="date"')}${f('minicial', 'Monto de la cuota inicial depositada (S/)', '', '', 'inputmode="decimal"')}
          <label>Tipo de crédito del cliente<select id="fz-tcred"><option value="">—</option><option value="tradicional">Tradicional</option><option value="mivivienda">MiVivienda</option><option value="fondeo">MiVivienda fondeo propio</option></select></label>
          <label>¿Lo evaluó el BCP?<select id="fz-evbcp"><option value="">—</option><option value="si">Sí</option><option value="no">No</option></select></label>${f('colab', 'Colaborador del BCP que lo evaluó', '')}</div></details>
        <div id="fz-falta" class="small" style="margin:10px 0 6px"></div><div id="fz-btns" class="filters"></div>
        <details class="fe" style="margin-top:10px"><summary>¿Qué pide cada banco? (ayuda)</summary><div class="small" style="margin-top:6px">${FZ_AYUDA}</div></details></div>` });
    const G = (id) => (($('#fz-' + id) || {}).value || '').trim();
    const leer = () => { const t = ($('input[name=fz-t]:checked') || {}).value || 'emision'; return { tipo: t, emisor: G('em'), fecha: iso(today()), proyecto: op.proyecto || '', benef: G('benef'), importe: G('importe'), plazo: G('plazo'), nFianza: G('nFianza'), comprador: G('comprador'), inmueble: G('inmueble'),
      fechaContrato: G('fcontrato'), predio: G('predio'), partida: G('partida'), ctaRecaudadora: G('ctarec'), ctaLibre: G('ctalibre'), sectorista: G('sect'), ctaCrediobra: G('ccrio'), ctaComision: G('ccom'), ctaEspecial: G('cesp'), fechaMarco: G('fmarco'), montoInicial: G('minicial'),
      tipoCredito: G('tcred'), evaluadoBcp: G('evbcp'), colaboradorBcp: G('colab'), empresa: { razon: G('erazon'), ruc: G('eruc'), domicilio: G('edom'), rep: d0.empresa.rep, repCargo: d0.empresa.repCargo } }; };
    const pintar = () => { const d = leer(), lista = FIANZA.DOCS[`${d.emisor}:${d.tipo}`], dlg = $('#dlg');
      $('#fz-nf').style.display = d.tipo === 'renov' ? '' : 'none'; $('#fz-bcpd').style.display = d.emisor === 'BCP' ? '' : 'none';
      const fa = [...new Set(lista.flatMap(([k]) => FIANZA.faltas(d, k === 'anexoc' ? 'anexoc' : k)))];
      $('#fz-falta').innerHTML = fa.length ? `<span class="txt-amar">Falta: ${fa.map(esc).join(', ')}.</span> <span class="muted">Saldrá con puntos para completar a mano.</span>` : '<span class="txt-verde">Datos completos.</span>';
      $('#fz-btns').innerHTML = lista.map(([k, l]) => `<button type="button" class="btn pri" data-fzdoc="${k}">Word · ${esc(l)}</button>`).join(''); };
    const dlg = $('#dlg'); dlg.addEventListener('input', pintar); dlg.addEventListener('change', (e) => { if (e.target.name === 'fz-t') { const pl = $('#fz-plazo'); if (['180 días', '6 meses'].includes(pl.value)) pl.value = e.target.value === 'renov' ? '6 meses' : '180 días'; } pintar(); }); pintar();
    dlg.querySelector('#fz-btns').onclick = (e) => { const b = e.target.closest('[data-fzdoc]'); if (!b) return; const d = leer(), k = b.dataset.fzdoc;
      S.params.fianzaProy = { ...(S.params.fianzaProy || {}), [op.proyecto]: { predio: d.predio, partida: d.partida, ctaRecaudadora: d.ctaRecaudadora, ctaLibre: d.ctaLibre, sectorista: d.sectorista, ctaCrediobra: d.ctaCrediobra, ctaComision: d.ctaComision, ctaEspecial: d.ctaEspecial, fechaMarco: d.fechaMarco, empresaRazon: d.empresa.razon, empresaRuc: d.empresa.ruc, empresaDom: d.empresa.domicilio } }; save();
      FIANZA.docx(d, k).then(bl => { download(FIANZA.nombreArchivo(d, k), bl); toast('Word descargado'); }).catch(er => toast('No se pudo generar: ' + er.message)); };
  }
  function cfDevolver(o) {
    modal({ title: `Carta fianza devuelta · ${o.cliente}`, ok: '↩Marcar como devuelta', body: `<p class="small" style="margin-top:0">Carta <b>${esc(o.fin_nCarta || '—')}</b>. Al marcarla como devuelta deja de generar alertas de vencimiento.</p><div class="form"><label>Fecha de devolución<input type="date" id="cf-fd" value="${iso(today())}"></label></div>`,
      onOk: (dlg) => { const fd = dlg.querySelector('#cf-fd').value; if (!fd) { toast('Elige la fecha'); return false; }
        setField(o.id, 'fin_fDevolucion', fd); setField(o.id, 'fin_cfEstado', 'Devuelta'); toast('Carta marcada como devuelta'); render(true); } });
  }
  function exportCf() {
    const list = cfRows(), maxR = Math.max(0, ...list.map(r => vencimientos(r.o).length - 1));
    const data = list.map((r, i) => { const x = { Item: i + 1 }; CF_COLS.forEach(c => { if (c.h === 'Renovaciones' || c.h === 'Vencimiento actual') return; const v = c.v(r); x[c.h] = !filled(v) ? '' : c.t === 'n' ? Number(v) : c.t === 'd' ? xlDate(v) : v; });
      const V = vencimientos(r.o); x['Vcto'] = V[0] ? xlDate(V[0]) : ''; for (let k = 1; k <= maxR; k++) x[`Vcto renovación ${k}`] = V[k] ? xlDate(V[k]) : ''; x['Estado'] = r.st.t; return x; });
    const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ 'Sin datos': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' });
    if (data.length) { const keys = Object.keys(data[0]), ci = keys.indexOf('Monto fianza'), rg = XLSX.utils.decode_range(ws['!ref']); for (let r = 1; r <= rg.e.r; r++) { const cell = ws[XLSX.utils.encode_cell({ r, c: ci })]; if (cell && cell.t === 'n') cell.z = '#,##0.00'; }
      ws['!cols'] = keys.map(k => ({ wch: k === 'Cliente' || k === 'Empresa' ? 34 : Math.max(11, k.length + 2) })); ws['!autofilter'] = { ref: ws['!ref'] }; }
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Cartas fianza'); XLSX.writeFile(wb, `Cartas_fianza_${iso(today())}.xlsx`, { cellDates: true }); toast(`Excel con ${list.length} cartas fianza`);
  }

  /* ---- Inscripciones (Formalización): estado del trámite notarial y registral de cada cliente ---- */
  const enFormalizacion = (r) => r.d.state.for !== 'porllegar'; // en Formalización o ya pasó por ella
  // estado: el elegido por la asistente; si no hay, se deduce de las fechas
  const insEstado = (o) => o.for_estadoIns || (o.for_fInscripcion || o.for_fIndep ? 'Inscrito' : o.for_fIngresoNotaria ? 'Ingresado a notaría' : 'Pendiente');
  const INS_GRUPO = { Inscrito: 'ok', 'En calificación (SUNARP)': 'cal', Observado: 'obs', 'Sin respuesta': 'obs', 'Ingresado a notaría': 'not', 'Docs enviados a notaría': 'not', 'Pendiente conformidad de notaría (adenda)': 'not', 'Email enviado': 'not', Pendiente: 'pend' };
  const INS_BADGE = { ok: 'verde', cal: '', obs: 'rojo', not: 'amar', pend: 'gris', bf: 'bf' };
  const insFilter = () => flt('inscripciones', { q: '', emp: '', proy: '', bco: '', not: '', grp: '', page: 1, size: '20' });
  const INS_COLS = [
    { h: 'Proyecto', v: r => r.o.proyecto }, { h: 'Empresa', v: r => empresaDe(r.o) || r.ep[r.o.proyecto] || '' }, { h: 'Dpto.', v: r => r.o.unidad },
    { h: 'Comprador', v: r => r.o.cliente }, { h: 'DNI', v: r => r.o.dni }, { h: 'Banco financia', v: r => r.o.banco }, { h: 'Ejecutivo de banco', v: r => r.o.ejecBanco },
    { h: 'Celular ejecutivo', v: r => r.o.con_bcoTel }, { h: 'Email ejecutivo', v: r => r.o.con_bcoCorreo }, { h: 'Carta N°', v: r => r.o.fin_nCarta },
    { h: 'Estado', v: r => insEstado(r.o) }, { h: 'Bien futuro', v: r => r.d.state.for === 'espera' ? `En espera · reapertura ${fdate(r.o.for_bfReapertura) || 'sin fecha'}${r.o.for_bfMotivo ? ' · ' + r.o.for_bfMotivo : ''}` : r.o.for_bfReabierto ? `Reabierto el ${fdate(r.o.for_bfReabierto)}` : '' }, { h: 'Notaría', v: r => r.o.con_notaria }, { h: 'Abogado', v: r => r.o.con_abogado },
    { h: 'Correo / cel. notaría', v: r => [r.o.con_notEmail, r.o.con_notCel || r.o.con_notTel].filter(Boolean).join(' · ') }, { h: 'Kardex', v: r => r.o.con_kardexMonto },
    { h: 'Código', v: r => r.o.for_codigo }, { h: 'Título', v: r => r.o.for_titulo }, { h: 'Copia SUNARP en Evolta', v: r => r.o.for_copiaEvolta || 'PENDIENTE' }, { h: 'Ingreso notaría', v: r => r.o.for_fIngresoNotaria, t: 'd' },
    { h: 'Días en trámite', v: r => r.d.notIni && !r.o.for_fInscripcion && r.d.state.for !== 'espera' ? diff(today(), pd(r.d.notIni)) : null, t: 'i' },
    { h: 'Inscripción', v: r => r.o.for_fInscripcion, t: 'd' }, { h: 'Observación', v: r => r.o.for_obsIns }];
  function insRows() {
    const F = insFilter(), ep = empresaProy(), ord = { obs: 0, cal: 1, not: 2, pend: 3, bf: 4, ok: 5 };
    return rows().filter(enFormalizacion).map(r => ({ ...r, ep, grp: r.d.state.for === 'espera' ? 'bf' : INS_GRUPO[insEstado(r.o)] || 'pend' }))
      .filter(r => match(r, F.q) && (!F.emp || (empresaDe(r.o) || ep[r.o.proyecto]) === F.emp) && (!F.proy || r.o.proyecto === F.proy) && (!F.bco || r.o.banco === F.bco) && (!F.not || r.o.con_notaria === F.not) && (!F.grp || r.grp === F.grp))
      .sort((a, b) => ord[a.grp] - ord[b.grp] || (a.grp === 'bf' ? String(a.o.for_bfReapertura || '9').localeCompare(String(b.o.for_bfReapertura || '9')) : 0) || String(a.o.for_fIngresoNotaria || '9').localeCompare(String(b.o.for_fIngresoNotaria || '9')));
  }
  function vInscripciones() {
    const F = insFilter(), id = 'rg-ins', sla = S.params.slaNot || 20;
    const build = () => {
      const all = insRows(), size = +F.size || 20, pages = Math.max(1, Math.ceil(all.length / size)); F.page = Math.min(Math.max(1, F.page || 1), pages);
      const page = all.slice((F.page - 1) * size, F.page * size), n = (g) => all.filter(r => r.grp === g).length;
      const kpi = (v, l, g, c) => `<div class="kpi ${F.grp === g ? 'on' : ''}" data-act="ins-grp" data-k="${g}" role="button" tabindex="0"><div class="n ${c || ''}">${v}</div><div class="small muted">${l}</div></div>`;
      const ed = can('a_edit');
      const cols = INS_COLS.map(c => ({ h: c.h, cls: c.t === 'i' ? 'r' : '', s: r => c.v(r) ?? '', f: r => { const v = c.v(r);
        if (c.h === 'Estado') return ed ? `<select class="ins-sel b-${INS_BADGE[r.grp]}" data-ins="${r.o.id}">${CRM.ESTADOS_INS.map(e => `<option ${e === v ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>` : `<span class="badge ${INS_BADGE[r.grp]}">${esc(v)}</span>`;
        if (c.h === 'Bien futuro') { if (!v) return '<span class="muted">—</span>'; if (r.d.state.for !== 'espera') return `<span class="small muted">${esc(v)}</span>`; const n = r.o.for_bfReapertura ? diff(pd(r.o.for_bfReapertura), today()) : null;
          return `<span class="badge bf">${r.o.for_bfReapertura ? fdate(r.o.for_bfReapertura) : 'Sin fecha'}</span> <span class="small ${n != null && n <= 7 ? 'txt-amar' : 'muted'}">${n == null ? '' : n < 0 ? `pasó hace ${-n} d` : n === 0 ? 'hoy' : `en ${n} d`}</span>${ed ? ` <button class="btn sm" data-act="bf-reabrir" data-op="${r.o.id}">Reabrir</button>` : ''}<div class="small muted">${esc(r.o.for_bfMotivo || '')}</div>`; }
        if (c.h === 'Días en trámite') return v == null ? '<span class="muted">—</span>' : `<span class="${v > sla ? 'txt-rojo' : v >= sla - (S.params.anticipo || 2) ? 'txt-amar' : ''}"><b>${v}</b> / ${sla}</span>`;
        return !filled(v) ? '<span class="muted">—</span>' : c.t === 'd' ? fdate(v) : c.h === 'Comprador' ? `<a href="#/cliente/${r.o.id}"><b>${esc(v)}</b></a>` : esc(v); } }));
      const pager = `<div class="pager"><span class="small muted">${all.length ? `${(F.page - 1) * size + 1}–${Math.min(F.page * size, all.length)} de ${all.length}` : '0 inscripciones'}</span><button class="btn sm" data-act="ins-page" data-p="${F.page - 1}" ${F.page <= 1 ? 'disabled' : ''}>‹ Anterior</button><span class="small">Página <b>${F.page}</b> de ${pages}</span><button class="btn sm" data-act="ins-page" data-p="${F.page + 1}" ${F.page >= pages ? 'disabled' : ''}>Siguiente ›</button></div>`;
      return `<div class="kpis ops-kpis">${kpi(all.length, 'En formalización', '')}${kpi(n('obs'), 'Observadas / sin respuesta', 'obs', 'txt-rojo')}${kpi(n('cal'), 'En calificación SUNARP', 'cal')}${kpi(n('not'), 'En notaría', 'not', 'txt-amar')}${kpi(n('pend'), 'Pendientes de iniciar', 'pend')}${n('bf') || F.grp === 'bf' ? kpi(n('bf'), 'Bien futuro (en espera)', 'bf', 'txt-bf') : ''}${kpi(n('ok'), 'Inscritas', 'ok')}</div>${F.grp === 'bf' ? bfResumen(all.filter(r => r.grp === 'bf')) : ''}
        ${pager}<div class="ops-tw full ins-tw">${tbl(id + '-t', cols, page, 'No hay expedientes con estos filtros.')}</div>${all.length > size ? pager : ''}`;
    };
    const base = rows().filter(enFormalizacion).map(r => r.o), ep = empresaProy(), opts = (fn) => [...new Set(base.map(fn).filter(Boolean))].sort().map(x => [x, x]);
    const sel = (k, label, o, noAll) => `<select data-f="inscripciones" data-k="${k}" data-r="${id}">${noAll ? '' : `<option value="">${label}</option>`}${o.map(([v, l]) => `<option value="${esc(v)}" ${String(F[k]) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `${pageHead('Inscripciones', 'Avance de la formalización de cada cliente: notaría, kardex, código, título y estado de la inscripción.', `<button class="btn pri" data-act="export-ins">Exportar a Excel</button>`, `Se listan los clientes que están en Formalización o ya pasaron por ella. Cambia el <b>Estado</b> directo en la tabla: al marcar "Inscrito" se registra la fecha de inscripción. "Días en trámite" cuenta desde el ingreso a notaría (plazo: ${sla} días). Código, título y observación se editan en la ficha → Formalización. Los datos del banco y la notaría vienen de Contratos (Notaría y Kardex/Banco).`)}
      <div class="filters"><input type="search" placeholder="Buscar comprador, DNI, dpto…" value="${esc(F.q)}" data-f="inscripciones" data-k="q" data-r="${id}">
        ${sel('not', 'Todas las notarías', opts(o => o.con_notaria))}
        <details class="fe cli-mas" ${F.emp || F.proy || F.bco ? 'open' : ''}><summary>Más filtros</summary><div class="filters" style="margin-top:6px">${sel('emp', 'Todas las empresas', opts(o => empresaDe(o) || ep[o.proyecto]))}${sel('proy', 'Todos los proyectos', opts(o => o.proyecto))}${sel('bco', 'Todos los bancos', opts(o => o.banco))}</div></details>
        ${sel('size', '', [['20', '20 por página'], ['30', '30 por página'], ['50', '50 por página']], true)}</div>
      ${region(id, build)}`;
  }
  function exportIns() {
    const list = insRows(), data = list.map((r, i) => { const x = { Item: i + 1 }; INS_COLS.forEach(c => { const v = c.v(r); x[c.h] = !filled(v) ? '' : c.t === 'd' ? xlDate(v) : v; }); return x; });
    const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ 'Sin datos': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' });
    if (data.length) { ws['!cols'] = Object.keys(data[0]).map(k => ({ wch: k === 'Comprador' || k === 'Empresa' || k.startsWith('Email') || k.startsWith('Correo') ? 32 : Math.max(10, k.length + 2) })); ws['!autofilter'] = { ref: ws['!ref'] }; }
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Inscripciones'); XLSX.writeFile(wb, `Inscripciones_${iso(today())}.xlsx`, { cellDates: true }); toast(`Excel con ${list.length} expedientes`);
  }

  /* ---- Constancia de cierre de etapa (etiqueta PDF A6) ---- */
  const STAGE_HEX = { cob: '#2c6db4', con: '#7448b0', fin: '#b86e12', for: '#1c8658', pos: '#be3f76' };
  const fechaCulm = (o, k) => k === 'cob' ? o.cob_fCulm : k === 'con' ? (o.con_fCulm || [o.con_fFirmaCliente, o.con_fFirmaRL].filter(Boolean).sort().pop())
    : k === 'fin' ? (o.fin_tipo === 'No aplica' ? '' : o.fin_tipoSolicitud === 'MINUTA DE LEVANTAMIENTO' ? o.for_fFirmaMinuta : o.fin_fEmision) : k === 'for' ? o.for_fIndep : '';
  const cotejoTxt = (c) => !c ? 'No cotejado' : `${fdate(iso(new Date(c.ts)))} · ${c.pendientes ? c.pendientes + ' pendientes' : 'todo coincide'}`;
  function stickerDatos(o, d, k) {
    const D = [], add = (l, v) => { if (filled(v)) D.push([l, v]); };
    if (k === 'cob') {
      add('Precio de venta', money(o.precio)); add('Inicial recibida', money(d.cobRecibido)); add('Saldo inicial por recibir', money(num(o.cob_porRecibir) || 0));
      add('Inicio de cobranza', fdate(o.cob_fInicio)); add('Días de atención', d.cobDiasAt != null ? `${d.cobDiasAt} (objetivo ${S.params.plazo})` : '');
      if (o.evolta) { add('Estado de cuenta Evolta', `consultado ${fdate(o.evolta.consulta)}`); add('Pagado / por pagar (Evolta)', `${money(o.evolta.pagado)} / ${money(o.evolta.porPagar)}`); }
    } else if (k === 'con') {
      add('Asistente legal', o.con_asistente); add('Validación', fdate(o.con_fValidacion)); add('Cláusula enviada', o.con_clausula);
      if (o.clausula && o.clausula.generada) add('Cláusula adicional generada', fdate(iso(new Date(o.clausula.generada))));
      add('Firma cliente', fdate(o.con_fFirmaCliente)); add('Firma rep. legal', fdate(o.con_fFirmaRL)); add('Notaría', o.con_notaria); add('N° Kardex', o.con_kardexMonto);
      add('Datos en CRM Evolta', o.con_datosCRM); add('Cotejo Notaría y Kardex/Banco', cotejoTxt(o.nkbCheck)); add('Cumplimiento de plazo', d.conCump);
    } else if (k === 'fin') {
      add('Carta fianza / minuta', o.fin_tipo); add('Tipo de solicitud', o.fin_tipoSolicitud); add('N° carta fianza', o.fin_nCarta); add('Monto carta fianza', o.fin_cfMonto != null ? money(o.fin_cfMonto) : '');
      add('Solicitud', fdate(o.fin_fSolicitud)); add('Emisión / activación', fdate(o.fin_fEmision)); add('Vencimiento / vigencia', fdate(o.fin_fVenc)); add('Desembolso', fdate(o.fin_fDesembolso));
      if (o.fin_tipo !== 'No aplica' && o.fin_tipoSolicitud !== 'MINUTA DE LEVANTAMIENTO') { add('Cotejo Carta Fianza', cotejoTxt(o.cfCheck)); add('Estado de la carta', cfEstado(o).t); add('Devolución', fdate(o.fin_fDevolucion)); }
    } else if (k === 'for') {
      add('Inicio formalización', fdate(o.for_fInicio)); add('Levantamiento de hipoteca', o.for_aplicaLev); add('Ingreso a notaría', fdate(o.for_fIngresoNotaria));
      add('Inscripción SUNARP', fdate(o.for_fInscripcion)); add('Independización', fdate(o.for_fIndep)); add('Estado', o.for_estado);
      add('Código de inscripción', o.for_codigo); add('N° de título SUNARP', o.for_titulo); add('Copia simple en Evolta', o.for_copiaEvolta);
    } else if (k === 'pos') { add('Derivado a postventa', o.pos_derivado); add('Unidad entregada', o.pos_entregada); }
    return D;
  }
  /* Cierre de etapa en 3 pasos: 1) el responsable firma que culminó, 2) la jefatura revisa y da V°B° (u observa),
     3) recién entonces se descarga la constancia con ambas firmas (nombre, fecha y hora). */
  const fechaHora = (ts) => new Date(ts).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const fullName = (n) => { const u = user(n); return (u && u.full) || n; };
  const isJefe = (n) => { const u = user(n || S.actor); return !!(u && (u.admin || u.stage === JEFATURA)); };
  const canFirmar = (o, d, k) => { const u = user(S.actor); return !!u && (u.admin || u.stage === k || d.owner[k] === S.actor); };
  const cierre = (o, k) => (o.cierres || {})[k];
  function setCierre(o, k, c, logTxt) {
    o.cierres = { ...(o.cierres || {}), [k]: c }; (pendingOps[o.id] = pendingOps[o.id] || {}).cierres = o.cierres;
    S.log.push({ ts: Date.now(), usuario: S.actor, opId: o.id, etapa: k, campo: 'cierre', antes: '', despues: logTxt }); commit();
  }
  const pendientesVB = () => S.ops.flatMap(o => Object.entries(o.cierres || {}).filter(([, c]) => c.estado === 'pendiente').map(([k, c]) => ({ o, k, c }))).sort((a, b) => a.c.firma.ts - b.c.firma.ts);
  function stickerBar(o, d, k) {
    if (d.state[k] !== 'culminada') return '';
    if (k === 'fin' && o.fin_tipo === 'No aplica') return '<span class="small muted">Este cliente no requiere Finanzas: Contratos indicó que no aplica carta fianza ni minuta de levantamiento.</span>';
    const c = cierre(o, k), firma = c && c.firma ? `Firmado por <b>${esc(c.firma.nombre || fullName(c.firma.por))}</b> · ${fechaHora(c.firma.ts)}` : '';
    let html;
    if (!c || c.estado === 'observado') html = `${c && c.obs ? `<div class="ev-falta">↩<b>Observado por ${esc(c.obs.por)}</b> (${fechaHora(c.obs.ts)}): ${esc(c.obs.motivo)}</div>` : ''}
      ${canFirmar(o, d, k) ? `<button class="btn sm pri" data-act="cierre-firmar" data-op="${o.id}" data-s="${k}">Firmar culminación de la etapa</button> <span class="small muted">La jefatura la revisará y dará su V°B°.</span>` : '<span class="small muted">Esperando que el responsable firme la culminación.</span>'}
      ${CIERRE_ESTRICTO.has(k) && d.check[k].some(x => !x.done) ? `<span class="small txt-amar">Faltan ${d.check[k].filter(x => !x.done).length} punto(s) para que el proceso esté saneado: no se podrá firmar hasta completarlos.</span>` : ''}`;
    else if (c.estado === 'pendiente') html = `<div class="small">${firma}</div><div class="small cl-wait">Derivado a jefatura · esperando V°B°</div>
      ${isJefe() ? `<button class="btn sm pri" data-act="cierre-vb" data-op="${o.id}" data-s="${k}">Dar V°B°</button> <button class="btn sm" data-act="cierre-obs" data-op="${o.id}" data-s="${k}">↩Observar</button>` : ''}`;
    else html = `<div class="small">${firma}</div><div class="small nkb-ok">V°B° de <b>${esc(c.vb.nombre || fullName(c.vb.por))}</b> · ${fechaHora(c.vb.ts)}</div>
      <button class="btn sm" data-act="sticker" data-op="${o.id}" data-s="${k}">Descargar constancia (PDF)</button> <span class="small muted">código ${esc(c.codigo)}</span>`;
    return `<div class="cierre"><b>Cierre de la etapa</b>${html}</div>`;
  }
  // Finanzas y Formalización solo se cierran con el proceso saneado: ningún punto pendiente
  const CIERRE_ESTRICTO = new Set(['fin', 'for']);
  async function cierreFirmar(o, k) {
    const d = D.get(o.id), faltan = d.check[k].filter(x => !x.done), pend = faltan.length;
    if (CIERRE_ESTRICTO.has(k) && pend) {
      return modal({ title: `Aún no se puede cerrar ${STAGE[k].name}`, ok: 'Entendido', cancel: '', body: `<p style="margin-top:0">Para emitir la constancia, el proceso de <b>${STAGE[k].name}</b> debe estar <b>saneado</b>. Falta:</p>
        <ul class="chk">${faltan.map(x => `<li><span class="tk"></span><span class="cl">${esc(x.label)}</span></li>`).join('')}</ul>
        <p class="small muted">${k === 'for' ? 'La copia simple que emite SUNARP debe estar cargada en digital en el CRM Evolta y su N° de título registrado en la ficha (Formalización → Editar datos a mano).' : 'La carta fianza debe estar cotejada con Evolta y al día: renovada si venció, o marcada como devuelta (pantalla Cartas fianza).'}</p>` });
    }
    if (!(user(S.actor) || {}).full) toast('Consejo: pide al administrador que registre tu nombre completo en Equipo para que salga en la constancia');
    if (!await ask(`Firmarás como ${fullName(S.actor)} que culminaste la etapa ${STAGE[k].name} de ${o.cliente}.${pend ? ` Quedan ${pend} punto(s) sin marcar: la constancia saldrá "con observaciones".` : ''} Se registrará tu nombre, fecha y hora y se derivará a jefatura para su V°B°.`, 'Firmar')) return;
    setCierre(o, k, { estado: 'pendiente', firma: { por: S.actor, nombre: fullName(S.actor), ts: Date.now() } }, `Firma de culminación (${STAGE[k].name})`);
    toast('Firmado. Derivado a jefatura para V°B°'); render(true);
  }
  async function cierreVB(o, k) {
    const c = cierre(o, k); if (!c || c.estado !== 'pendiente' || !isJefe()) return;
    const falta = D.get(o.id).check[k].filter(x => !x.done);
    if (CIERRE_ESTRICTO.has(k) && falta.length) return toast(`No se puede dar V°B°: falta ${falta.map(x => x.label).join(' · ')}. Obsérvalo para que lo complete.`);
    if (!await ask(`Darás tu V°B° al cierre de ${STAGE[k].name} de ${o.cliente}, firmado por ${c.firma.por} el ${fechaHora(c.firma.ts)}. Se registrará tu nombre, fecha y hora.`, 'Dar V°B°')) return;
    const ts = Date.now();
    setCierre(o, k, { ...c, estado: 'aprobado', vb: { por: S.actor, nombre: fullName(S.actor), ts }, codigo: `${o.id}-${k.toUpperCase()}-${CONSTANCIA.codigo([o.id, k, c.firma.ts, ts, S.actor])}` }, `V°B° de jefatura (${STAGE[k].name})`);
    toast('V°B° registrado. Ya se puede descargar la constancia'); render(true);
  }
  function cierreObs(o, k) {
    const c = cierre(o, k); if (!c || !isJefe()) return;
    modal({ title: `Observar cierre · ${STAGE[k].name}`, ok: '↩Devolver con observación', body: `<div class="form"><label>¿Qué debe corregir ${esc(c.firma.por)}?<textarea id="obs-m" placeholder="Ej.: Falta cotejar la carta fianza con Evolta"></textarea></label></div>`,
      onOk: (dlg) => { const m = dlg.querySelector('#obs-m').value.trim(); if (!m) { toast('Escribe la observación'); return false; }
        setCierre(o, k, { ...c, estado: 'observado', obs: { por: S.actor, ts: Date.now(), motivo: m } }, `Cierre observado (${STAGE[k].name}): ${m}`); toast('Devuelto al responsable'); render(true); } });
    setTimeout(() => { const t = $('#obs-m'); t && t.focus(); }, 60);
  }
  async function sticker(id, k) {
    const o = getOp(id), d = D.get(id), st = STAGE[k], c = o && cierre(o, k); if (!o || !st) return;
    if (!c || c.estado !== 'aprobado') return toast('Primero se necesita la firma del responsable y el V°B° de jefatura');
    const ts = Date.now(), cod = c.codigo;
    toast('Generando constancia…');
    try {
      const blob = await CONSTANCIA.pdf({ stage: { n: st.n, name: st.name, color: STAGE_HEX[k] }, cliente: o.cliente, id: o.id, dni: o.dni, proyecto: o.proyecto, unidad: o.unidad,
        responsable: fullName(d.owner[k]), fechaCulm: fdate(fechaCulm(o, k)) || '—', checks: d.check[k].map(c => ({ label: c.label, done: c.done })), datos: stickerDatos(o, d, k),
        firma: { por: c.firma.nombre || fullName(c.firma.por), cuando: fechaHora(c.firma.ts), rol: (user(c.firma.por) || {}).rol || '' }, vb: { por: c.vb.nombre || fullName(c.vb.por), cuando: fechaHora(c.vb.ts), rol: (user(c.vb.por) || {}).rol || '' },
        codigo: cod, generado: new Date(ts).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }), por: S.actor });
      download(`CONSTANCIA ${st.name.toUpperCase()} ${o.id} ${(o.cliente || '').replace(/[\\/:*?"<>|,]/g, '').slice(0, 40)}.pdf`, blob);
      const reg = { ts, por: S.actor, codigo: cod, conforme: d.check[k].every(c => c.done) };
      o.stickers = { ...(o.stickers || {}), [k]: reg }; (pendingOps[o.id] = pendingOps[o.id] || {}).stickers = o.stickers;
      S.log.push({ ts, usuario: S.actor, opId: o.id, etapa: k, campo: 'constancia', antes: '', despues: `${st.name} · ${cod}${reg.conforme ? '' : ' (con observaciones)'}` });
      commit(); toast('Constancia descargada'); render(true);
    } catch (e) { console.error(e); toast('No se pudo generar la constancia: ' + e.message); }
  }

  /* ---- Pestañas de Evolta (Notaría y Kardex/Banco, Carta Fianza): mismos campos y cotejo con una captura ---- */
  const TAB_F = (tk) => CRM.EV_TABS[tk].groups.flatMap(g => g.f), filled = (v) => v !== undefined && v !== null && v !== '';
  const nkbNorm = (f, v) => !filled(v) ? '' : f.t === 'number' ? String(Number(String(v).replace(/,/g, ''))) : EVOLTA.fold(String(v)).replace(/\s+/g, ' ').trim();
  const G_TITLES = (tk) => CRM.EV_TABS[tk].groups.map(g => g.t).join(', ');
  function tabStatus(o, tk) {
    const F = TAB_F(tk), faltan = F.filter(f => !filled(o[f.k])).length, c = o[tk + 'Check'], lbl = (ks) => ks.map(k => (F.find(f => f.k === k) || {}).l).join(', ');
    const cot = c ? `Último cotejo con Evolta: ${new Date(c.ts).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })} · ${esc(c.por || '')}` : 'Aún no se ha cotejado con Evolta.';
    const det = c && c.pendientes ? [c.faltaEvolta.length && `<div><b>Completar en Evolta:</b> ${esc(lbl(c.faltaEvolta))}</div>`, c.faltaAmbos.length && `<div><b>Falta en ambos:</b> ${esc(lbl(c.faltaAmbos))}</div>`, (c.faltaCrm || []).length && `<div><b>Está en Evolta, falta en el CRM:</b> ${esc(lbl(c.faltaCrm))}</div>`, c.difieren.length && `<div>≠ <b>Distinto en Evolta:</b> ${esc(lbl(c.difieren))}</div>`].filter(Boolean).join('') : '';
    const ok = CRM.tabOk(o, tk);
    return `<div id="st-${tk}" class="${ok ? 'small nkb-ok' : 'ev-falta'}">${ok ? 'Completo y cotejado con Evolta.' : `${faltan ? `<b>${faltan} campo${faltan > 1 ? 's' : ''} por completar en el CRM.</b> ` : ''}${cot}`}${ok ? ' ' + cot : ''}${det}</div>`;
  }
  function tabHtml(o, tk) {
    const T = CRM.EV_TABS[tk], G = T.groups;
    const card = (gs) => `<div class="nkb-card ${T.wide ? 'nkb-row' : ''}">${gs.map(g => `<div class="nkb-t">${g.t}</div>${g.f.map(f => fieldInput(o, { k: f.k, l: f.l, t: f.t || 'text', list: { ejecBanco: 'ejecBanco', con_notaria: 'notaria', con_abogado: 'abogado' }[f.k] }, 'siempre')).join('')}`).join('')}</div>`;
    return `<details class="nkb-det"><summary><b>${T.ic} ${T.t}</b> <span class="small muted">· ${TAB_F(tk).filter(f => !filled(o[f.k])).length} campos por completar · toca para abrir</span></summary><div class="nkb"><div class="nkb-h"><b>${T.ic} ${T.t}</b><span class="small muted">mismos campos que la pestaña de Evolta</span><button class="btn sm pri" data-act="evtab" data-tab="${tk}" data-op="${o.id}">Pegar captura de Evolta</button></div>
      ${tabStatus(o, tk)}<details class="fe-mas"><summary>Ver o corregir los datos de esta pestaña <span class="muted small">· ${TAB_F(tk).filter(f => !filled(o[f.k])).length} por completar</span></summary><div class="nkb-grid" style="--cols:${T.cols.length}">${T.cols.map(c => card(c.map(i => G[i]))).join('')}</div></details></div></details>`;
  }
  function openTab(op, tk) {
    let ev = null;
    const T = CRM.EV_TABS[tk], F = TAB_F(tk);
    modal({ title: `Cotejar ${T.t} con Evolta · ${op.cliente}`, ok: 'Guardar cotejo', wide: true,
      body: `<ol class="small" style="margin:0 0 10px;padding-left:18px"><li>En Evolta abre la venta y entra a la pestaña <b>${T.t}</b>.</li>
        <li>Toma una captura (<b>Windows + Shift + S</b>) y pégala abajo con <b>Ctrl + V</b>. También puedes seleccionar el texto de la pestaña, copiarlo y pegarlo.</li></ol>
        <div class="nkb-paste" contenteditable="true" tabindex="0" data-ph="Haz clic aquí y pega (Ctrl + V)"></div>
        <p class="small" style="margin:8px 0"><label class="btn sm">Elegir imagen…<input type="file" accept="image/*" id="nkb-img" hidden></label></p>${tk === 'nkb' ? `<div class="nkb-abo"><b class="small">Control de Evolta (no viene en la captura)</b><div class="f-grid"><label class="f">Documentos a notaría<select id="nkb-doc"><option value=""></option>${['ENVIADOS', 'PENDIENTES', 'INCOMPLETOS'].map(x => `<option ${op.con_docsNotaria === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label class="f">Cheque en CRM Evolta<select id="nkb-che"><option value=""></option>${['SI', 'NO'].map(x => `<option ${op.con_cheque === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label class="f">Estado del kardex<select id="nkb-kar"><option value=""></option>${['Pendiente', 'En proceso', 'Completo', 'Observado', 'No corresponde'].map(x => `<option ${op.con_estadoKardex === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label class="f">Datos ingresados al CRM Evolta<select id="nkb-dat"><option value=""></option>${['INGRESADO', 'NO INGRESADO'].map(x => `<option ${op.con_datosCRM === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div><div class="f-grid" style="margin-top:8px"><label class="f">Abogado / doctor a cargo en notaría<input id="nkb-abo" list="dl-abogado" value="${esc(op.con_abogado || '')}" autocomplete="off"></label><label class="f">Fecha de asignación del abogado<input type="date" id="nkb-fab" value="${esc(op.con_fAsignaAbogado || (op.con_abogado ? '' : iso(today())))}"></label></div></div>` : ''}<div id="nkb-res"></div>`,
      onOk: () => {
        if (!ev) { toast('Primero pega la captura o el texto de Evolta'); return false; }
        $$('#nkb-res [data-nk]').forEach(c => { if (c.checked) setField(op.id, c.dataset.nk, ev[c.dataset.nk]); });
        if (tk === 'nkb') { [['nkb-doc', 'con_docsNotaria'], ['nkb-che', 'con_cheque'], ['nkb-kar', 'con_estadoKardex'], ['nkb-dat', 'con_datosCRM']].forEach(([i, k]) => { const v = ($('#' + i) || {}).value || ''; if (v) setField(op.id, k, v); });
          const ab = (($('#nkb-abo') || {}).value || '').trim(), fa = ($('#nkb-fab') || {}).value || ''; if (ab) setField(op.id, 'con_abogado', ab); if (ab && fa && +fa.slice(0, 4) >= 1990) setField(op.id, 'con_fAsignaAbogado', fa); }
        const faltaEvolta = [], faltaAmbos = [], faltaCrm = [], difieren = [];
        F.forEach(f => { const a = nkbNorm(f, ev[f.k]), b = nkbNorm(f, op[f.k]); if (!a && !b) faltaAmbos.push(f.k); else if (!a) faltaEvolta.push(f.k); else if (!b) faltaCrm.push(f.k); else if (a !== b) difieren.push(f.k); });
        const chk = { ts: Date.now(), por: S.actor, faltaEvolta, faltaAmbos, faltaCrm, difieren, pendientes: faltaEvolta.length + faltaAmbos.length + faltaCrm.length + difieren.length, evolta: ev };
        op[tk + 'Check'] = chk; (pendingOps[op.id] = pendingOps[op.id] || {})[tk + 'Check'] = chk;
        S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: T.stage, campo: 'cotejo_' + tk, antes: '', despues: chk.pendientes ? `${chk.pendientes} pendientes` : 'Todo coincide' });
        commit(); toast(chk.pendientes ? `Cotejo guardado: ${chk.pendientes} pendientes` : 'Todo coincide con Evolta'); render(true);
      } });
    const dlg = $('#dlg'), res = dlg.querySelector('#nkb-res'), box = dlg.querySelector('.nkb-paste');
    const show = (text) => {
      const r = EVOLTA.readTab(text, tk);
      if (r.found < T.min) { ev = null; res.innerHTML = `<div class="ev-falta">No reconocí la pestaña <b>${T.t}</b>. Revisa que la captura muestre todos sus recuadros (${G_TITLES(tk)}).</div>`; return; }
      ev = r.values;
      const row = (f) => {
        const a = nkbNorm(f, ev[f.k]), b = nkbNorm(f, op[f.k]), show = (v) => filled(v) ? esc(f.t === 'date' ? fdate(v) : String(v)) : '<span class="muted">—</span>';
        let st, box = '';
        if (!a && !b) st = '<span class="badge rojo">Falta en ambos</span>';
        else if (!a) st = '<span class="badge amar">Completar en Evolta</span>';
        else if (!b) { st = '<span class="badge amar">Falta en el CRM</span>'; box = `<label class="small"><input type="checkbox" data-nk="${f.k}" checked> copiar al CRM</label>`; }
        else if (a !== b) { st = '<span class="badge rojo">Distinto</span>'; box = `<label class="small"><input type="checkbox" data-nk="${f.k}"> usar el de Evolta</label>`; }
        else st = '<span class="badge verde">Coincide</span>';
        return `<tr><td>${esc(f.l)}</td><td>${show(op[f.k])}</td><td>${show(ev[f.k])}</td><td>${st}</td><td>${box}</td></tr>`;
      };
      const todos = F.map(f => ({ f, a: nkbNorm(f, ev[f.k]), b: nkbNorm(f, op[f.k]) })), tipo = (x) => !x.a && !x.b ? 'amb' : !x.a ? 'evo' : !x.b ? 'copiar' : x.a !== x.b ? 'dist' : 'ok';
      const cnt = (t) => todos.filter(x => tipo(x) === t).length, tabla = (L) => `<div class="ev-tw"><table class="ev-t"><thead><tr><th>Campo</th><th>Nuestro CRM</th><th>Evolta (captura)</th><th>Estado</th><th></th></tr></thead><tbody>${L.map(x => row(x.f)).join('')}</tbody></table></div>`;
      const atn = todos.filter(x => ['dist', 'amb', 'evo'].includes(tipo(x))), cop = todos.filter(x => tipo(x) === 'copiar'), oks = todos.filter(x => tipo(x) === 'ok');
      res.innerHTML = `<div class="ev-res-sum"><b>${cop.length}</b> datos se copian al CRM · <b>${oks.length}</b> ya coinciden · <b>${atn.length ? '' : ''} ${atn.length}</b> para revisar</div>
        ${atn.length ? `<p class="small" style="margin:8px 0 4px"><b>Revisa estos:</b></p>${tabla(atn)}` : ''}
        ${cop.length ? `<details class="fe-mas"><summary>Ver los ${cop.length} datos que se copiarán</summary>${tabla(cop)}</details>` : ''}
        ${oks.length ? `<details class="fe-mas"><summary>Ver los ${oks.length} datos que ya coinciden</summary>${tabla(oks)}</details>` : ''}        <p class="small muted">Lee la captura con atención: si algún dato salió mal leído, corrígelo luego a mano en la ficha.</p>`;
    };
    const fromImage = async (file) => {
      res.innerHTML = '<div class="small muted">Leyendo la imagen… <b id="nkb-pg">0%</b> (la primera vez tarda un poco más)</div>';
      try { show(await EVOLTA.ocr(file, p => { const g = $('#nkb-pg'); if (g) g.textContent = p + '%'; })); } catch (e) { res.innerHTML = `<div class="ev-falta">No se pudo leer la imagen: ${esc(e.message)}</div>`; }
    };
    box.addEventListener('paste', (e) => {
      e.preventDefault();
      const img = [...(e.clipboardData.items || [])].find(i => i.type.startsWith('image/'));
      if (img) { box.textContent = 'Captura pegada'; return fromImage(img.getAsFile()); }
      const t = e.clipboardData.getData('text/plain'); box.textContent = t.slice(0, 400); show(t);
    });
    dlg.querySelector('#nkb-img').onchange = (e) => { const f = e.target.files[0]; if (f) { box.textContent = '' + f.name; fromImage(f); } };
    setTimeout(() => box.focus(), 60);
  }

  /* ---- Bien futuro (Formalización): ventas que aún no se pueden inscribir. Quedan "en espera" al 100%, con el plazo detenido,
     y vuelven a "en curso" al reabrirlas (el plazo notarial se cuenta desde la reapertura). ---- */
  const bfDias = (f) => f ? diff(pd(f), today()) : null;
  function bfBar(o, d) {
    if (d.state.for === 'espera') { const n = bfDias(o.for_bfReapertura);
      return `<div class="bf-box"><span class="bf-ic"></span><div class="bf-tx"><b>Bien futuro: aún no se puede inscribir.</b><br>Motivo: <b>${esc(o.for_bfMotivo || 'sin motivo')}</b>. Reapertura estimada: <b>${o.for_bfReapertura ? fdate(o.for_bfReapertura) : 'sin fecha'}</b>${n == null ? '' : n < 0 ? ` (pasó hace ${-n} días)` : n === 0 ? ' (hoy)' : ` (en ${n} días)`}.${o.for_bfDesde ? ` En espera desde el ${fdate(o.for_bfDesde)}` : ''}${o.for_bfPor ? ` · lo registró ${esc(o.for_bfPor)}` : ''}.<br><span class="small muted">El plazo está detenido: no cuenta como fuera de plazo ni baja la productividad.</span></div>
        ${can('a_edit') ? `<div class="bf-acc"><button class="btn sm bf-btn" data-act="bf-reabrir" data-op="${o.id}">Reabrir ahora</button><button class="btn sm" data-act="bf-editar" data-op="${o.id}">Cambiar fecha o motivo</button></div>` : ''}</div>`; }
    if (d.state.for !== 'actual' || !can('a_edit')) return o.for_bfReabierto ? `<p class="small muted" style="margin:6px 0">Bien futuro reabierto el ${fdate(o.for_bfReabierto)}: el plazo notarial se cuenta desde esa fecha.</p>` : '';
    return `<div class="ev-bar"><button class="btn sm bf-btn" data-act="bf-pausar" data-op="${o.id}">Bien futuro: pasar a espera</button> <span class="small muted">Para ventas que aún no se pueden inscribir.${o.for_bfReabierto ? ` Reabierto el ${fdate(o.for_bfReabierto)}.` : ''}</span></div>`;
  }
  function bfDialogo(o, editar) {
    const otros = editar ? [] : rows(true).filter(r => r.o.id !== o.id && r.o.proyecto && r.o.proyecto === o.proyecto && r.d.state.for === 'actual');
    const fx = o.for_bfReapertura || '', mot = o.for_bfMotivo || CRM.BF_MOTIVOS[0];
    modal({ title: editar ? 'Bien futuro · cambiar fecha o motivo' : 'Pasar a espera · Bien futuro', ok: editar ? 'Guardar' : 'Pasar a espera',
      body: `<div class="form"><label>Motivo<select id="bf-m">${CRM.BF_MOTIVOS.map(m => `<option ${m === mot ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
        <label>Fecha estimada de reapertura<input type="date" id="bf-f" value="${esc(fx)}" min="${iso(today())}"></label>
        ${otros.length ? `<label class="bf-chk"><input type="checkbox" id="bf-todos"><span>Aplicar también a las <b>${otros.length} ventas más</b> del proyecto ${esc(o.proyecto)} que están en Formalización</span></label>` : ''}
        <p class="small muted" style="margin:0">Los pasos ya hechos se conservan. El plazo se detiene y vuelve a contarse al reabrir. Aparecerá en Agenda y en Mi día 7 días antes de la fecha.</p></div>`,
      onOk: () => {
        const f = $('#bf-f').value, m = $('#bf-m').value; if (!f) { toast('Indica la fecha estimada de reapertura'); return false; }
        const lista = [o, ...(($('#bf-todos') || {}).checked ? otros.map(r => r.o) : [])];
        lista.forEach(x => applyMany(x.id, { for_bfEstado: 'En espera', for_bfMotivo: m, for_bfReapertura: f, for_bfDesde: x.for_bfEstado === 'En espera' && x.for_bfDesde ? x.for_bfDesde : iso(today()), for_bfPor: x.for_bfEstado === 'En espera' && x.for_bfPor ? x.for_bfPor : fullName(S.actor) }));
        toast(editar ? '✓ Bien futuro actualizado' : `${lista.length === 1 ? 'Venta en espera' : lista.length + ' ventas en espera'} hasta el ${fdate(f)}`); rerenderOp(o.id);
      } });
  }
  async function bfReabrir(o) {
    if (!await ask(`¿Reabrir la formalización de ${o.cliente}? Vuelve a "En curso" y el plazo notarial se cuenta desde hoy.`, 'Reabrir')) return;
    applyMany(o.id, { for_bfEstado: '', for_bfReabierto: iso(today()) }); toast('Formalización reabierta'); rerenderOp(o.id);
  }
  function bfResumen(L) {
    if (!L.length) return '';
    const pr = [...new Set(L.map(r => r.o.proyecto).filter(Boolean))], fx = L.map(r => r.o.for_bfReapertura).filter(Boolean).sort()[0];
    return `<div class="bf-res"><b>${L.length}</b> ${L.length === 1 ? 'venta en espera' : 'ventas en espera'} por bien futuro · <b>${pr.length}</b> ${pr.length === 1 ? 'proyecto' : 'proyectos'} (${esc(pr.join(', '))})${fx ? ` · próxima reapertura <b>${fdate(fx)}</b>` : ''}. No cuentan como vencidas.</div>`;
  }

  /* ---- Acta de entrega (Postventa): el Generador de Actas se abre dentro del CRM y se llena con los datos del cliente.
     Está en el mismo sitio de GitHub Pages, por eso el CRM puede escribir en sus campos. ---- */
  const ACTAS_URL = '/GENERADOR-ACTAS/';
  const ACTA_PROY = ['direccion', 'urbanizacion', 'distrito', 'provincia', 'razon_social', 'ruc']; // datos del edificio: se recuerdan por proyecto
  const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
  const actaLocal = () => { try { return JSON.parse(localStorage.getItem('crm-mg-acta') || '{}'); } catch (e) { return {}; } };
  const partes = (f) => { const [y, m, d] = f.split('-'); return { d: String(+d), m: MESES_L[+m - 1], y }; };
  const actaBar = (o) => `<div class="ev-bar"><button class="btn sm" data-act="acta" data-op="${o.id}">Generar acta de entrega</button>${o.acta ? ` <span class="small muted">Última: ${fechaHora(o.acta.ts)} · ${esc(o.acta.por)}</span>` : ''}</div>`;
  function openActa(o) {
    modal({ title: `Acta de entrega · ${o.cliente}`, ok: 'Cerrar', cancel: '', wide: true, onOk: () => render(true),
      body: `<p class="small muted" style="margin-top:0">El generador ya tiene los datos del cliente. <b>Revisa lo resaltado en amarillo</b> (falta o hay que confirmar) y toca "Generar y descargar Acta (Word)". <a href="${ACTAS_URL}" target="_blank" rel="noopener">Abrir en otra pestaña ↗</a></p>
        <iframe id="acta-fr" class="acta-fr" src="${ACTAS_URL}" title="Generador de actas de entrega"></iframe>` });
    const fr = $('#acta-fr');
    fr.onload = () => { try { llenarActa(fr.contentDocument, o); } catch (e) { console.error(e); toast('No se pudo llenar el acta automáticamente: complétala a mano'); } };
  }
  function llenarActa(doc, o) {
    const f = (id) => doc.getElementById(id);
    const put = (id, v, ev = 'input') => { const el = f(id); if (!el || v == null) return; if (el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); };
    const mark = (id) => { const el = f(id); if (!el) return; el.style.outline = '2px solid #e0a21b'; el.style.outlineOffset = '1px'; el.addEventListener('input', () => { el.style.outline = ''; }, { once: true }); };
    const fill = (id, v) => { put(id, v || ''); if (!v) mark(id); };
    const m = o.minuta || {}, cl = o.clausula || {}, comps = (cl.compradores && cl.compradores.length ? cl.compradores : m.compradores) || [];
    const proyEjemplo = (f('proyecto').value || '').toUpperCase(), guardado = { ...actaLocal()[o.proyecto], ...(S.params.actaProy || {})[o.proyecto] };
    // unidad
    const esEst = /^\s*EST/i.test(o.unidad || ''), num = ((o.unidad || '').toUpperCase().match(/[A-Z]?-?\d{2,4}/) || [''])[0];
    f(esEst ? 'tab_est' : 'tab_dpto').click();
    fill(esEst ? 'num_estacionamiento' : 'departamento', num);
    put('proyecto', o.proyecto || '');
    fill('area_ocupada', m.areaOcupada); fill('area_techada', m.areaTechada);
    // edificio y vendedora: lo recordado del proyecto; si es el proyecto del ejemplo se deja; si no, queda vacío para llenar
    const mismo = (o.proyecto || '').toUpperCase() === proyEjemplo;
    ACTA_PROY.forEach(k => { if (guardado && guardado[k]) put(k, guardado[k]); else if (!mismo) fill(k, ''); });
    if (empresaDe(o)) put('razon_social', empresaDe(o)); if (m.vendedora && m.vendedora.ruc) put('ruc', m.vendedora.ruc);
    // compradores (de la cláusula o de la minuta; si no hay, los del CRM)
    const c1 = comps[0] || { nombre: o.cliente, dni: o.dni }, TR = { 'Sr.': 'Sr.|o', 'Sra.': 'Sra.|a', 'Srta.': 'Srta.|a' };
    if (TR[c1.trat]) put('tratamiento', TR[c1.trat], 'change'); else mark('tratamiento');
    fill('estado_civil', c1.ec); fill('nombre_cliente', (c1.nombre || o.cliente || '').toUpperCase()); fill('dni_cliente', c1.dni || o.dni);
    const c2 = comps[1];
    put('tiene_segundo', !!c2, 'change');
    if (c2) { fill('nombre_cliente2', (c2.nombre || '').toUpperCase()); fill('dni_cliente2', c2.dni); if (c2.trat) put('tratamiento2', c2.trat === 'Sr.' ? 'o' : 'a', 'change'); else mark('tratamiento2'); }
    // fecha del contrato (minuta), cláusula adicional generada en el CRM y fecha del acta (hoy)
    if (m.fechaMinuta) { const p = partes(m.fechaMinuta); put('fc_dia', p.d); put('fc_mes', p.m); put('fc_anio', p.y); } else ['fc_dia', 'fc_mes', 'fc_anio'].forEach(k => fill(k, ''));
    if (cl.generada && cl.fecha) { f('btn_add_clausula').click(); const p = partes(cl.fecha); ['dia', 'mes', 'anio'].forEach((k, i) => { const el = doc.querySelector(`#clausulas_lista [data-field="${k}"]`); if (el) { el.value = [p.d, p.m, p.y][i]; el.dispatchEvent(new Event('input', { bubbles: true })); } }); }
    const h = partes(iso(today())); put('fa_dia', h.d); put('fa_mes', h.m[0].toUpperCase() + h.m.slice(1)); put('fa_anio', h.y); mark('fa_dia');
    // al generar: se recuerda la dirección del edificio para el proyecto y queda registrado en el CRM
    f('form').addEventListener('submit', () => {
      const datos = Object.fromEntries(ACTA_PROY.map(k => [k, (f(k).value || '').trim()]));
      if (isAdmin()) S.params.actaProy = { ...(S.params.actaProy || {}), [o.proyecto]: datos }; // configuración compartida: solo la administración la escribe
      else try { localStorage.setItem('crm-mg-acta', JSON.stringify({ ...actaLocal(), [o.proyecto]: datos })); } catch (e) { }
      const a = { ts: Date.now(), por: S.actor }; o.acta = a; (pendingOps[o.id] = pendingOps[o.id] || {}).acta = a;
      S.log.push({ ts: a.ts, usuario: S.actor, opId: o.id, etapa: 'pos', campo: 'acta', antes: '', despues: 'Acta de entrega generada' }); commit();
    });
  }

  /* ---- Cláusula adicional (desde la minuta que exporta Evolta) ---- */
  const BANCO_LARGO = { BCP: 'BANCO DE CRÉDITO DEL PERÚ', INTERBANK: 'BANCO INTERNACIONAL DEL PERÚ - INTERBANK', BBVA: 'BBVA PERÚ', SCOTIABANK: 'SCOTIABANK PERÚ', BANBIF: 'BANCO INTERAMERICANO DE FINANZAS', PICHINCHA: 'BANCO PICHINCHA', GNB: 'BANCO GNB PERÚ' };
  const CL_PASOS = [['con_clEnvComercial', '1. Enviada al equipo comercial'], ['con_clDevComercial', '2. Firmada por el cliente y devuelta por comercial'], ['con_clEnvBanco', '3. Enviada al banco'],
    ['con_clObsLevantada', '4. Observación del banco levantada (si hubo)'], ['fin_fDesembolso', '5. Desembolso del banco'], ['con_fIngresoNotariaDesemb', '6. File de desembolso ingresado a notaría']];
  const campoDe = (k) => Object.values(FIELDS).flat().find(f => f.k === k);
  function clRecorridoHtml(o) {
    const t = (k) => { const x = tramo(o, k); return x.dias == null ? '<span class="muted">—</span>' : `${semDot(x.sem)} <b>${x.dias}</b> / ${x.meta} d${x.enCurso ? ' <span class="muted">en curso</span>' : ''}`; };
    const porConf = o.con_clFechasOk && o.con_clFechasOk !== 'Sí';
    return `<details class="cl-rec" ${o.con_clEnvComercial || o.clausula ? 'open' : ''}><summary><b>Recorrido de la cláusula</b>${porConf ? ' <span class="badge amar">Fechas por confirmar</span>' : ''}</summary>
      <p class="small muted" style="margin:6px 0 0">Pon la fecha de cada paso el mismo día que ocurre. El CRM calcula solos los días y avisa si se pasa de la meta.</p>
      <div class="cl-rec-t small"><span>Comercial (firma del cliente): ${t('clc')}</span><span>Banco → desembolso: ${t('clb')}</span><span>Desembolso → notaría: ${t('dnot')}</span></div>
      <div class="f-grid">${CL_PASOS.map(([k, l]) => fieldInput(o, { ...campoDe(k), l })).join('')}${fieldInput(o, campoDe('con_clObsBanco'))}${fieldInput(o, campoDe('con_clFechasOk'))}${fieldInput(o, campoDe('con_clObs'))}</div></details>`;
  }
  const clauseBar = (o) => `<div id="clrec-${o.id}">${clRecorridoHtml(o)}</div><div class="ev-bar"><button class="btn sm" data-act="clausula" data-op="${o.id}">Generar cláusula adicional${o.minuta || (o.clausula && o.clausula.manual) ? '' : ' (subir minuta PDF o Word)'}</button>${o.minuta ? '' : ` <button class="btn sm" data-act="clausula-manual" data-op="${o.id}" title="Para contratos de bien terminado o si no tienes la minuta">Sin minuta: llenar a mano</button>`}${o.clausula && o.clausula.generada ? ` <span class="small muted">Última: ${new Date(o.clausula.generada).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })} · ${esc(o.clausula.por || '')}</span>` : ''}</div>`;
  /* ---- Carta notarial de resolución (cláusula sexta): datos de la minuta + revisión + Word con el formato del área ---- */
  const CN_K = 'crm-mg-carta-firma';
  function openCarta(op) {
    const m = op.minuta || {}; let fir = {}; try { fir = JSON.parse(localStorage.getItem(CN_K) || '{}'); } catch (e) { }
    const d = CARTA.borrador(m, { hoy: iso(today()), firma: fir.firma || (m.vendedora && m.vendedora.rep) || '', cargo: fir.cargo || 'Gerente General', dirProyecto: dirEnProy(op.proyecto) || m.dirLote || '' });
    if (!d.empresa) d.empresa = empresaDe(op) || empEnProy(op.proyecto) || '';
    const uno = d.compradores.length === 1, dirOficial = !!dirEnProy(op.proyecto);
    const fila = (c, i) => `<div class="cn-g3"><label>Apellidos, Nombres<input id="cn-n${i}" value="${esc(c.nombre)}" class="${c.aviso ? 'cn-warn' : ''}"></label><label>Documento<select id="cn-d${i}"><option ${c.doc !== 'CE' ? 'selected' : ''}>DNI</option><option ${c.doc === 'CE' ? 'selected' : ''}>CE</option></select></label><label>N°<input id="cn-x${i}" value="${esc(c.num)}" inputmode="numeric"></label></div>${c.aviso ? '<p class="cn-src">En la minuta el nombre venía pegado (falta un espacio): corrígelo.</p>' : ''}`;
    const sec = (t, b, abre) => abre === undefined ? `<div class="cn-sec"><h4>${t}</h4>${b}</div>` : `<details class="cn-sec" ${abre ? 'open' : ''}><summary><b>${t}</b>${abre ? '' : ' <span class="small muted">· ya está completo; ábrelo solo para revisar o cambiar</span>'}</summary><div style="margin-top:10px">${b}</div></details>`;
    modal({ title: `Carta notarial de resolución · ${op.cliente}`, ok: 'Descargar Word', wide: true,
      body: `<div class="form cn-form">
        <div class="${d.deMinuta ? 'cn-ok' : 'cn-note'}">${d.deMinuta ? `Datos tomados de la minuta${d.fechaContrato ? ` del <b>${fdate(d.fechaContrato)}</b>` : ''}${m.cargado ? ` (cargada el ${fdate(iso(new Date(m.cargado)))})` : ''}. Revisa lo resaltado en amarillo.` : 'Esta minuta se cargó antes de esta mejora: las causales usan el <b>texto estándar</b>. Para usar el texto exacto de su minuta, toca “Cargar otra minuta”.'}
          <button type="button" class="btn sm" data-act="carta-otra" data-op="${op.id}" style="margin-left:8px">Cargar otra minuta</button></div>
        ${sec('1. Destinatarios', d.compradores.map(fila).join('') + (uno ? `<label style="max-width:160px;margin-top:8px">Trato<select id="cn-trato"><option>Sr.:</option><option>Sra.:</option></select></label>` : '') + `<label style="margin-top:8px">Dirección de notificación · de la minuta; cámbiala si el cliente se mudó<textarea id="cn-dir" rows="2">${esc(d.direccion)}</textarea></label>`, !(d.compradores.every(c => c.nombre && c.num) && d.direccion))}
        ${sec('2. Contrato', `<div class="cn-g2"><label>Fecha de suscripción<input type="date" id="cn-fc" value="${esc(d.fechaContrato)}"></label><label>Inmueble(s)<input id="cn-in" value="${esc(d.inmueble)}"></label>
          <label>Edificio (nombre)<input id="cn-ed" value="${esc(d.edificio)}"></label><label>Empresa (membrete)<input id="cn-em" value="${esc(d.empresa)}"></label></div>
          <label style="margin-top:8px">Dirección oficial del proyecto ${dirOficial ? '<span class="cn-src">· <b>de Configurar</b></span>' : '<span class="cn-src">· viene del lote de la minuta: corrígela (se guarda para el proyecto)</span>'}<input id="cn-dp" value="${esc(d.dirProyecto)}" class="${dirOficial ? '' : 'cn-warn'}"></label>`, !(d.fechaContrato && d.inmueble && d.dirProyecto && dirOficial))}
        ${sec('3. Causales incumplidas <span class="cn-src">(texto de su minuta, cláusula 6.1: marca una o más)</span>', d.literales.map((l, i) => `<label class="cn-cau"><input type="checkbox" data-cnl="${i}"><b>${'ABCD'[i]})</b><span>${esc(l)}</span></label>`).join(''))}
        ${sec('4. Carta', `<div class="cn-g2"><label>Fecha de la carta<input type="date" id="cn-f" value="${esc(d.fecha)}"></label><label>Ciudad<input id="cn-ci" value="Lima"></label>
          <label>Firma (nombre)<input id="cn-fi" value="${esc(d.firma)}"></label><label>Cargo<input id="cn-ca" value="${esc(d.cargo)}"></label></div>
          <label class="cn-chk"><input type="checkbox" id="cn-pe" checked><span>Incluir el párrafo de penalidad (numeral 6.2) y el de costos incurridos</span></label>`, !(d.firma && d.cargo))}
        <p class="small muted" style="margin:0">El texto fijo es el de las cartas del área. Se descarga en Word, con el mismo membrete y formato, para revisarlo antes de llevarlo a la notaría.</p></div>`,
      onOk: () => {
        const v = (id) => ($('#' + id) || {}).value || '';
        d.compradores = d.compradores.map((c, i) => ({ nombre: v('cn-n' + i).trim(), doc: v('cn-d' + i), num: v('cn-x' + i).trim() }));
        d.trato = uno ? v('cn-trato') : 'Sres.:'; d.direccion = v('cn-dir').trim(); d.fechaContrato = v('cn-fc'); d.inmueble = v('cn-in').trim(); d.edificio = v('cn-ed').trim();
        d.empresa = v('cn-em').trim(); d.dirProyecto = v('cn-dp').trim(); d.fecha = v('cn-f'); d.ciudad = v('cn-ci').trim() || 'Lima'; d.firma = v('cn-fi').trim(); d.cargo = v('cn-ca').trim(); d.penalidad = $('#cn-pe').checked;
        d.marcadas = [...document.querySelectorAll('[data-cnl]')].filter(x => x.checked).map(x => +x.dataset.cnl);
        const falta = [!d.marcadas.length && 'marca al menos una causal', d.compradores.some(c => !c.nombre || !c.num) && 'completa nombres y documentos', !d.direccion && 'la dirección de notificación', !d.dirProyecto && 'la dirección del proyecto', !d.fechaContrato && 'la fecha del contrato', !d.firma && 'quién firma'].filter(Boolean);
        if (falta.length) { toast('Falta: ' + falta.join(', ')); return false; }
        try { localStorage.setItem(CN_K, JSON.stringify({ firma: d.firma, cargo: d.cargo })); } catch (e) { }
        if (!dirOficial && can('a_params')) setDirProyecto(op.proyecto, d.dirProyecto); // se recuerda para las próximas cartas del proyecto
        toast('Generando la carta…');
        CARTA.docx(d).then(blob => {
          download(CARTA.nombreArchivo(d), blob);
          op.carta = { ts: Date.now(), por: S.actor, causales: d.marcadas.map(i => 'ABCD'[i]).join(', ') }; (pendingOps[op.id] = pendingOps[op.id] || {}).carta = op.carta;
          op.resoluciones = [...rsLista(op), { id: 'R' + Date.now().toString(36), t: 'carta', fGen: iso(today()), ts: Date.now(), por: S.actor, solicita: '' }]; pendingOps[op.id].resoluciones = op.resoluciones;
          S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'con', campo: 'carta_notarial', antes: '', despues: `Word generado · causales ${op.carta.causales}` }); commit();
          toast('✓ Carta notarial descargada: revísala antes de llevarla a la notaría'); rerenderOp(op.id);
        }).catch(e => { console.error(e); toast('No se pudo generar la carta: ' + e.message); });
      } });
    document.querySelectorAll('[data-cnl]').forEach(x => x.addEventListener('change', () => x.closest('.cn-cau').classList.toggle('on', x.checked)));
  }
  const keepClause = (op, D) => { op.clausula = D; (pendingOps[op.id] = pendingOps[op.id] || {}).clausula = D; save();
    if ((D.obsInterna || '') !== (op.con_clObs || '')) setField(op.id, 'con_clObs', D.obsInterna || '');
    const fc = D.fechasConfirmadas ? 'Sí' : (D.obsInterna ? 'No, por confirmar' : (op.con_clFechasOk || '')); if (fc !== (op.con_clFechasOk || '')) setField(op.id, 'con_clFechasOk', fc); };
  function setPath(o, path, v) { const k = path.split('.'); let x = o; k.slice(0, -1).forEach(p => { x = x[p]; }); x[k[k.length - 1]] = v; }
  const getPath = (o, path) => path.split('.').reduce((x, p) => x && x[p], o);
  function clauseCollect(box, D) {
    box.querySelectorAll('[name]').forEach(el => setPath(D, el.name, el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) || 0 : el.value));
    D.pago.items.forEach(it => { if (it.sub && it.sub.length) it.monto = it.sub.reduce((t, s) => t + (Number(s.monto) || 0), 0); });
  }
  // "minuta" armada con los datos de la ficha, para cuando no hay minuta de Evolta (p. ej. bien terminado)
  function minutaManual(op) {
    const precio = Number(op.precio) || 0, cred = Number(op.montoBanco) || 0, bono = Number(op.bono) || 0, ini = Math.max(precio - cred, 0);
    const sub = [{ monto: Math.max(ini - bono, 0), k: 'sep', texto: '' }]; if (bono) sub.push({ monto: bono, k: 'bbp', texto: '' });
    return { vendedora: {}, compradores: [{ trat: '', nombre: op.cliente || '', dni: op.dni || '', doc: 'DNI', ec: '', domicilio: '', nac: 'peruana' }], inmuebles: op.unidad ? `Departamento N° ${op.unidad}` : '', proyecto: op.proyecto || '', precio, fechaMinuta: '',
      pago: { incluir: true, num: 'VI', items: [{ monto: ini, k: 'ini', texto: '', sub }, { monto: cred, k: 'sal', texto: '', fecha: '' }] }, entrega: { incluir: false, num: 'VII', fecha: '' } };
  }
  // pendientes que impiden descargar el Word (se avisa qué falta y dónde)
  function clauseFaltas(D) {
    const f = [];
    if (D.compradores.some(c => !c.trat)) f.push('el trato (Sr. / Sra.) de cada comprador');
    if (D.compradores.some(c => !c.nombre || !c.dni)) f.push('nombre y DNI de cada comprador');
    if (!D.vendedora.razon || !D.vendedora.ruc || !D.vendedora.partida) f.push('los datos de la empresa vendedora');
    if (!D.fechaMinuta) f.push('la fecha de la minuta');
    if (!D.inmuebles) f.push('el inmueble');
    if (D.pago.incluir) D.pago.items.forEach((it, i) => { if (/_{4}/.test(it.texto || '') || (it.sub || []).some(x => /_{4}/.test(x.texto || ''))) f.push(`los espacios ____ del pago ${i + 1} (fecha, banco o cuenta)`); });
    if (D.entrega.incluir && D.tipo !== 'inmueble' && !D.entrega.fecha) f.push('la nueva fecha de entrega');
    return f;
  }
  function clauseForm(D, op) {
    const L = CLAUSULA, B = D.tipo === 'inmueble', inp = (name, val, label, o = {}) => `<label class="f ${o.w2 ? 'w2' : ''}">${label}<input name="${name}" value="${esc(val ?? '')}" ${o.type ? `type="${o.type}"` : ''} ${o.ro ? 'readonly' : ''} ${o.regen ? 'data-regen' : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}></label>`;
    const ta = (name, val, rows = 2) => `<textarea name="${name}" rows="${rows}">${esc(val || '')}</textarea>`;
    const sel = (name, val, opts) => `<select name="${name}" class="cl-k">${opts.map(([v, t]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const fecha = (name, r) => L.CON_FECHA.includes(r.k) ? `<label class="f cl-fe">A más tardar el<input type="date" name="${name}" value="${esc(r.fecha || '')}"></label>` : '';
    const total = D.pago.items.reduce((t, i) => t + (Number(i.monto) || 0), 0);
    const iEmp = L.EMPRESAS.findIndex(e => e.ruc === D.vendedora.ruc);
    const items = D.pago.items.map((it, i) => `<div class="cl-item"><div class="cl-row"><b>${i + 1}.</b> ${inp(`pago.items.${i}.monto`, it.monto, 'Monto (S/)', { type: 'number', ro: it.sub && it.sub.length })}${sel(`pago.items.${i}.k`, it.k || 'otro', L.TIPOS_ITEM)}${fecha(`pago.items.${i}.fecha`, it)}</div><div class="small muted cl-let">${L.montoNum(it.monto || 0, B)} (${L.montoLetras(it.monto || 0, B)})</div>${ta(`pago.items.${i}.texto`, it.texto)}
        ${(it.sub || []).map((x, j) => `<div class="cl-sub"><div class="cl-row">${B ? '■' : '–'} ${inp(`pago.items.${i}.sub.${j}.monto`, x.monto, 'Monto (S/)', { type: 'number' })}${sel(`pago.items.${i}.sub.${j}.k`, x.k || 'otro', L.TIPOS_SUB)}${fecha(`pago.items.${i}.sub.${j}.fecha`, x)}<button type="button" class="btn sm" data-cl="del-sub" data-i="${i}" data-j="${j}" title="Quitar este pago">✕</button></div><div class="small muted cl-let">${L.montoLetras(x.monto || 0, B)}</div>${ta(`pago.items.${i}.sub.${j}.texto`, x.texto)}</div>`).join('')}
        <div class="cl-row">${it.sub ? `<button type="button" class="btn sm" data-cl="add-sub" data-i="${i}">+ Agregar pago a este punto</button>` : `<button type="button" class="btn sm" data-cl="to-sub" data-i="${i}">+ Dividir en varios pagos</button>`} <button type="button" class="btn sm" data-cl="del-item" data-i="${i}">✕ Quitar este punto</button></div></div>`).join('');
    const pagosEv = op.evolta && (op.evolta.pagos || []).length;
    const faltas = clauseFaltas(D);
    const opc = (key, titulo, cuerpo, extra = '') => `<h3 class="cl-h"><label><input type="checkbox" name="${key}.incluir" ${D[key].incluir ? 'checked' : ''}> ${titulo}</label>${extra}</h3>${D[key].incluir ? cuerpo : ''}`;
    return `<div class="cl"><p class="small muted" style="margin-top:0">${D.manual ? 'Cláusula llenada a mano con los datos de la ficha (sin minuta).' : 'Datos tomados de la minuta (Anexo I).'} Corrige lo necesario: los cambios aquí solo afectan a la cláusula. <button type="button" class="btn sm" data-cl="otra">${D.manual ? 'Cargar la minuta' : 'Cargar otra minuta'}</button></p>
      <div class="cl-guia"><b>1.</b> Revisa la empresa y el tipo de contrato · <b>2.</b> Revisa compradores · <b>3.</b> Arma la forma de pago eligiendo el <b>tipo</b> de cada pago (el texto se escribe solo, igual a las cláusulas firmadas) · <b>4.</b> Marca lo demás que se aclara · <b>5.</b> Descarga el Word.</div>
      ${faltas.length ? `<div class="ev-falta">Para descargar falta: ${faltas.map(esc).join(' · ')}</div>` : '<div class="guia ok">Todo listo para descargar el Word.</div>'}
      <h3>Empresa y tipo de contrato</h3><div class="f-grid"><label class="f">Empresa vendedora<select data-emp>${L.EMPRESAS.map((e, k) => `<option value="${k}" ${k === iEmp ? 'selected' : ''}>${e.razon}</option>`).join('')}<option value="-1" ${iEmp < 0 ? 'selected' : ''}>Otra (escribir abajo)</option></select></label>
        <label class="f w2">Tipo de contrato<select name="tipo"><option value="futuro" ${!B ? 'selected' : ''}>Bien futuro (en planos) · Anexo I, punto VI · MG Proyecto 22, 23, 24</option><option value="inmueble" ${B ? 'selected' : ''}>Bien inmueble (terminado) · Cláusula Cuarta · MG Vida, MG Villa</option></select></label></div>
      <p class="small muted" style="margin:4px 0 0">Al elegir la empresa se llenan solos el RUC, la partida, el domicilio y el representante. El tipo de contrato cambia la redacción (el de bien terminado va en MAYÚSCULAS, con cheque no negociable y cuenta Crediobra).</p>
      <h3>Minuta y bien</h3><div class="f-grid">${inp('fechaMinuta', D.fechaMinuta, 'Fecha de la minuta', { type: 'date' })}${inp('proyecto', D.proyecto, 'Proyecto')}${inp('inmuebles', D.inmuebles, 'Inmueble(s)', { w2: true, ph: 'Ej.: Dpto. N.º 405 + Estacionamiento N.º 1' })}${B ? inp('ubicacion', D.ubicacion, 'Dirección del inmueble (opcional: reemplaza "del Proyecto …")', { w2: true, ph: 'Ej.: Av. La Paz N° 1150, Urb. Miramar, Distrito de San Miguel…' }) : ''}</div>
      <h3>Compradores</h3>${D.compradores.map((c, i) => `<div class="f-grid cl-block"><label class="f">Trato<select name="compradores.${i}.trat"><option value="">Elegir…</option><option ${c.trat === 'Sr.' ? 'selected' : ''}>Sr.</option><option ${c.trat === 'Sra.' ? 'selected' : ''}>Sra.</option></select></label>${inp(`compradores.${i}.nombre`, c.nombre, 'Nombre completo', { w2: true })}${inp(`compradores.${i}.dni`, c.dni, 'DNI')}${inp(`compradores.${i}.ec`, c.ec, 'Estado civil')}${inp(`compradores.${i}.nac`, c.nac, 'Nacionalidad')}${inp(`compradores.${i}.domicilio`, c.domicilio, 'Domicilio', { w2: true })}${D.compradores.length > 1 ? `<button type="button" class="btn sm" data-cl="del-comp" data-i="${i}">✕ Quitar comprador</button>` : ''}</div>`).join('')}
      <p><button type="button" class="btn sm" data-cl="add-comp">+ Agregar comprador (cónyuge / copropietario)</button></p>
      <details class="cl-det"><summary><b>Datos de la vendedora</b> <span class="small muted">· ${esc(D.vendedora.razon || 'sin empresa')} · RUC ${esc(D.vendedora.ruc || '—')} · Partida ${esc(D.vendedora.partida || '—')}</span></summary><div class="f-grid">${inp('vendedora.razon', D.vendedora.razon, 'Razón social', { regen: true })}${inp('vendedora.ruc', D.vendedora.ruc, 'RUC')}${inp('vendedora.domicilio', D.vendedora.domicilio, 'Domicilio', { w2: true })}${inp('vendedora.rep', D.vendedora.rep, 'Representante')}${inp('vendedora.repDni', D.vendedora.repDni, 'DNI representante')}${inp('vendedora.repCargo', D.vendedora.repCargo, 'Cargo')}${inp('vendedora.partida', D.vendedora.partida, 'Partida electrónica')}${inp('vendedora.registro', D.vendedora.registro, 'Registro (texto después de la partida)', { w2: true })}</div></details>
      <h3>Cláusulas adicionales anteriores (antecedentes)</h3><p class="small muted" style="margin:0 0 6px">Si el cliente ya firmó otra cláusula adicional, agrégala: se menciona en la PRIMERA cláusula (Antecedentes).</p>
      ${(D.antecedentes || []).map((a, i) => `<div class="cl-item"><div class="f-grid">${inp(`antecedentes.${i}.fecha`, a.fecha, 'Fecha de esa cláusula', { type: 'date' })}<label class="f w2">Qué se acordó<input name="antecedentes.${i}.texto" value="${esc(a.texto || '')}" placeholder="Ej.: se modificó la forma de pago"></label></div><button type="button" class="btn sm" data-cl="del-ant" data-i="${i}">✕ Quitar</button></div>`).join('')}
      <p><button type="button" class="btn sm" data-cl="add-ant">+ Agregar cláusula antecedente</button></p>
      <h2 class="cl-sec">SEGUNDA · Qué se aclara</h2>
      ${!B ? opc('info', 'Información del Proyecto', `<p class="small muted" style="margin:0 0 4px">Texto del punto II de la minuta: corrígelo como debe quedar (dirección del lote, partida, municipalidad).</p>${ta('info.texto', D.info.texto, 5)}`, ` <span class="small muted">punto</span> <input name="info.num" value="${esc(D.info.num)}" class="cl-num"> <span class="small muted">del Anexo I</span>`) : ''}
      ${!B ? opc('bien', 'Bien / bienes objeto del contrato', `<p class="small muted" style="margin:0 0 4px">Texto del punto IV: tipo, vista, áreas y ambientes como deben quedar.</p>${ta('bien.texto', D.bien.texto, 5)}`, ` <span class="small muted">punto</span> <input name="bien.num" value="${esc(D.bien.num)}" class="cl-num"> <span class="small muted">del Anexo I</span>`) : ''}
      <h3 class="cl-h"><label><input type="checkbox" name="pago.incluir" ${D.pago.incluir ? 'checked' : ''}> Forma de pago</label> ${B ? `<span class="small muted">Cláusula</span> <input name="pago.clausula" value="${esc(D.pago.clausula || 'Cuarta')}" class="cl-num" style="width:80px">` : `<span class="small muted">punto</span> <input name="pago.num" value="${esc(D.pago.num)}" class="cl-num"> <span class="small muted">del Anexo I</span>`}</h3>
      ${D.pago.incluir ? `<div class="f-grid cl-cred">${inp('credito.banco', D.credito.banco, 'Banco del crédito hipotecario', { regen: true, ph: 'Ej.: BANCO BBVA' })}${inp('credito.bbpBanco', D.credito.bbpBanco, 'Banco del Bono BBP (si aplica)', { regen: true, ph: 'Si está vacío, se usa el banco del crédito' })}${B ? inp('credito.promotor', D.credito.promotor, 'Banco promotor (el cheque sale a nombre de la empresa / este banco)', { regen: true, ph: 'Ej.: BANCO DE CREDITO DEL PERU' }) + inp('credito.cuenta', D.credito.cuenta, 'Cuenta Crediobra N.º', { regen: true }) : ''}</div>
        ${B ? '<p class="small muted" style="margin:2px 0 6px">El banco promotor y la cuenta Crediobra se recuerdan por proyecto para la próxima cláusula.</p>' : ''}
        ${!D.pago.items.length ? '<div class="ev-falta">No se encontró la forma de pago en la minuta. Agrégala con <b>+ Agregar punto de pago</b> o usa los pagos registrados en Evolta.</div>' : ''}${pagosEv ? `<p class="small"><button type="button" class="btn sm" data-cl="evolta">Usar los pagos registrados en Evolta (${op.evolta.pagos.length})</button> <span class="muted">reemplaza los pagos de la cuota inicial</span></p>` : ''}
        <p class="small"><button type="button" class="btn sm" data-cl="rehacer">Rehacer los textos con el modelo</button> <span class="muted">Escribe de nuevo cada pago según su tipo. Si cambiaste un texto a mano y quieres conservarlo, elige "Texto libre".</span></p>
        ${items}<p><button type="button" class="btn sm" data-cl="add-item">+ Agregar punto de pago</button></p>
        <div class="${D.minutaPrecio && total !== D.minutaPrecio ? 'ev-falta' : 'small muted'}">Total: <b>${money(total)}</b>${D.minutaPrecio ? ` · precio en la minuta: ${money(D.minutaPrecio)}${total !== D.minutaPrecio ? ' no coincide' : ' ✓'}` : ''}</div>` : ''}
      ${!B ? opc('entrega', 'Fecha de entrega', `<div class="f-grid">${inp('entrega.fecha', D.entrega.fecha, 'Nueva fecha de entrega', { type: 'date' })}</div>`, ` <span class="small muted">punto</span> <input name="entrega.num" value="${esc(D.entrega.num)}" class="cl-num">`) : ''}
      ${opc('reserva', 'Dejar sin efecto la Reserva de Propiedad', '<p class="small muted" style="margin:0">Se agrega: “Dejar sin efecto la Reserva de Propiedad indicada en la Cláusula … de EL CONTRATO. Dejando expresa constancia que la transferencia del inmueble opera desde la suscripción EL CONTRATO”.</p>', ` <span class="small muted">Cláusula</span> <input name="reserva.clausula" value="${esc(D.reserva.clausula || 'Quinta')}" class="cl-num" style="width:80px">`)}
      ${opc('poder', 'Incluir poder irrevocable <span class="small muted">(los modelos actuales no lo llevan)</span>', `<div class="f-grid">${inp('poder.banco', D.poder.banco, 'Banco que otorga el crédito', { w2: true })}</div>`)}
      <h3>Observaciones y fechas</h3><div class="f-grid"><label class="f w2">Observaciones (no salen en el Word): fechas a confirmar, cambios pedidos<textarea name="obsInterna" rows="2">${esc(D.obsInterna || '')}</textarea></label></div><label class="cl-ok"><input type="checkbox" name="fechasConfirmadas" ${D.fechasConfirmadas ? 'checked' : ''}> <b>Fechas confirmadas</b> <span class="small muted">(si no, la ficha muestra "Fechas por confirmar")</span></label>
      <h3>Lugar y fecha de firma</h3><div class="f-grid">${inp('ciudad', D.ciudad, 'Ciudad')}${inp('fecha', D.fecha, 'Fecha', { type: 'date' })}</div></div>`;
  }
  function openClausula(op, manual) {
    const m = !manual && op.minuta ? op.minuta : null;
    const prev = op.clausula && (m ? op.clausula.minutaCargada === m.cargado : op.clausula.manual) ? op.clausula : null;
    let D;
    if (prev) D = CLAUSULA.normalizar(JSON.parse(JSON.stringify(prev)));
    else {
      const base = m ? JSON.parse(JSON.stringify(m)) : minutaManual(op), mv = base.vendedora || {};
      const emp = CLAUSULA.empresaDe({ ruc: mv.ruc, razon: mv.razon || op.empresa, proyecto: op.proyecto || base.proyecto });
      const mem = ((S.params.clProyecto || {})[op.proyecto]) || {}, banco = BANCO_LARGO[op.banco] || op.banco || '';
      D = { ...base, manual: !m, tipo: emp ? emp.tipo : 'futuro', vendedora: emp ? CLAUSULA.vendedoraDe(emp) : { ...mv, registro: '' },
        credito: { banco, bbpBanco: '', promotor: mem.promotor || '', cuenta: mem.cuenta || '' },
        info: { incluir: false, num: 'II', texto: base.infoTxt || '' }, bien: { incluir: false, num: 'IV', texto: base.bienTxt || '' }, reserva: { incluir: false, clausula: 'Quinta' },
        obsInterna: op.con_clObs || '', fechasConfirmadas: op.con_clFechasOk === 'Sí', minutaPrecio: base.precio, minutaCargada: m ? m.cargado : 'manual', poder: { incluir: false, banco }, ciudad: 'Lima', fecha: iso(today()) };
      CLAUSULA.normalizar(D);
      if (D.manual || D.tipo === 'inmueble') CLAUSULA.rehacerTextos(D); // sin minuta o bien terminado: textos del modelo
    }
    modal({ title: `Cláusula adicional · ${op.cliente}`, ok: 'Descargar Word', wide: true, body: clauseForm(D, op),
      onCancel: () => { if (box.isConnected) clauseCollect(box, D); keepClause(op, D); },
      onOk: (dlg) => {
        clauseCollect(box, D);
        const faltas = clauseFaltas(D);
        if (faltas.length) { redraw(); box.scrollTop = 0; toast('Falta completar: ' + faltas.join(' · ')); return false; }
        if (D.tipo === 'inmueble' && (D.credito.promotor || D.credito.cuenta) && op.proyecto && can('a_params')) { S.params.clProyecto = { ...(S.params.clProyecto || {}), [op.proyecto]: { promotor: D.credito.promotor, cuenta: D.credito.cuenta } }; save(); }
        CLAUSULA.docx(D).then(blob => {
          const name = `CLAUSULA ADICIONAL ${D.inmuebles.replace(/N\.?\s*[º°]\s*/g, '').replace(/[.\\/:*?"<>|]/g, '').toUpperCase()} - ${D.proyecto.replace(/^EDIFICIO\s+/i, '').toUpperCase()}.docx`;
          download(name, blob); D.generada = Date.now(); D.por = S.actor; keepClause(op, D);
          S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'con', campo: 'clausula', antes: '', despues: `Word generado · ${D.vendedora.razon} · ${D.tipo === 'inmueble' ? 'bien inmueble' : 'bien futuro'}` }); commit();
          toast('Cláusula descargada: revísala antes de enviarla'); dlg._ok = true; dlg.close(); render(true);
        }).catch(e => toast('No se pudo generar el Word: ' + e.message));
        return false;
      } });
    const dlg = $('#dlg'), box = dlg.querySelector('.dlg-b');
    let pintando = false; // al redibujar, el campo enfocado dispara otro "change": se ignora
    const redraw = () => { if (pintando) return; pintando = true; try { const y = box.scrollTop; box.innerHTML = clauseForm(D, op); box.scrollTop = y; } finally { pintando = false; } };
    const fila = (n) => getPath(D, n.split('.').slice(0, -1).join('.'));
    box.onchange = (e) => {
      const t = e.target, n = t.name || ''; if (pintando) return;
      if (!(/number|checkbox|date/.test(t.type) || t.tagName === 'SELECT' || t.dataset.regen !== undefined)) return;
      clauseCollect(box, D);
      if (t.dataset.emp !== undefined) { const em = CLAUSULA.EMPRESAS[+t.value]; if (em) { D.vendedora = CLAUSULA.vendedoraDe(em); D.tipo = em.tipo; } CLAUSULA.rehacerTextos(D); }
      else if (n === 'tipo' || t.dataset.regen !== undefined || /^compradores\.\d+\.trat$/.test(n)) CLAUSULA.rehacerTextos(D);
      else if (/^pago\.items\..*\.(k|fecha)$/.test(n)) {
        const r = fila(n);
        if (/^pago\.items\.\d+\.k$/.test(n)) { if (r.k === 'ini' && !r.sub) r.sub = [{ monto: r.monto || 0, k: 'dep', texto: '' }].map(x => ({ ...x, texto: CLAUSULA.textoModelo('dep', D, x) })); if (r.k !== 'ini' && r.sub) delete r.sub; }
        if (r.k !== 'otro') r.texto = CLAUSULA.textoModelo(r.k, D, r);
        else if (n.endsWith('.fecha') && r.fecha) { const f = 'a más tardar el ' + CLAUSULA.fechaLarga(r.fecha); r.texto = /a más tardar (?:el )?.+? del? \d{4}/i.test(r.texto) ? r.texto.replace(/a más tardar (?:el )?.+? del? \d{4}/i, f) : String(r.texto || '').replace(/[\s.,;]*$/, '') + ', ' + f + '.'; }
        D.pago.items.forEach(x => { if (x.sub && x.sub.length) x.monto = x.sub.reduce((t2, s2) => t2 + (Number(s2.monto) || 0), 0); });
      }
      redraw();
    };
    box.onclick = (e) => {
      const b = e.target.closest('[data-cl]'); if (!b) return;
      clauseCollect(box, D); const it = D.pago.items[+b.dataset.i], nuevo = (k, extra = {}) => { const r = { monto: 0, k, texto: '', fecha: '', ...extra }; r.texto = CLAUSULA.textoModelo(k, D, r); return r; };
      if (b.dataset.cl === 'add-item') D.pago.items.push(nuevo('sal'));
      if (b.dataset.cl === 'del-item') D.pago.items.splice(+b.dataset.i, 1);
      if (b.dataset.cl === 'to-sub' && it) { it.sub = [nuevo('dep', { monto: it.monto || 0 })]; it.k = 'ini'; it.texto = CLAUSULA.textoModelo('ini', D, it); }
      if (b.dataset.cl === 'add-ant') (D.antecedentes = D.antecedentes || []).push({ fecha: '', texto: '' });
      if (b.dataset.cl === 'del-ant') D.antecedentes.splice(+b.dataset.i, 1);
      if (b.dataset.cl === 'add-comp') D.compradores.push({ trat: '', nombre: '', dni: '', doc: 'DNI', ec: '', domicilio: (D.compradores[0] || {}).domicilio || '', nac: 'peruana' });
      if (b.dataset.cl === 'del-comp') D.compradores.splice(+b.dataset.i, 1);
      if (b.dataset.cl === 'add-sub') { const ult = it.sub[it.sub.length - 1]; it.sub.push(nuevo(ult && ult.k !== 'sep' ? ult.k : 'dep')); }
      if (b.dataset.cl === 'del-sub') it.sub.splice(+b.dataset.j, 1);
      if (b.dataset.cl === 'rehacer') { CLAUSULA.rehacerTextos(D); toast('Textos rehechos según el modelo de cada pago'); }
      if (b.dataset.cl === 'evolta') { if (!D.pago.items.length) D.pago.items.push(nuevo('ini', { sub: [] })); const ini = D.pago.items.find(x => x.sub) || D.pago.items[0]; ini.k = 'ini'; ini.texto = CLAUSULA.textoModelo('ini', D, ini); ini.sub = op.evolta.pagos.map((p2, k) => nuevo(k ? 'dep' : 'sep', { monto: p2.monto })); }
      if (b.dataset.cl === 'otra') { keepClause(op, D); ui.minOp = op.id; dlg.close(); return $('#minfile').click(); }
      D.pago.items.forEach(x => { if (x.sub && x.sub.length) x.monto = x.sub.reduce((t, s2) => t + (Number(s2.monto) || 0), 0); });
      redraw();
    };
  }
  async function loadMinuta(file, opId) {
    const op = getOp(opId); if (!op) return;
    toast('Leyendo la minuta…'); let m;
    try { const buf = await file.arrayBuffer(); m = CLAUSULA.parseMinuta(/\.docx$/i.test(file.name) ? await CARTA.leerDocx(buf) : await EVOLTA.readText(buf)); } catch (e) { console.error(e); const paraCarta = ui.minNext === 'carta'; ui.minNext = ''; if (!paraCarta && await ask(`No se pudo leer la minuta (${e.message}). Esto pasa con los contratos de bien terminado (Cláusula Cuarta). ¿Deseas llenar la cláusula a mano con los datos de la ficha?`)) return openClausula(op, true); return toast('No se pudo leer la minuta: ' + e.message); }
    const dnis = m.compradores.map(c => c.dni);
    if (op.dni && dnis.length && !dnis.includes(String(op.dni).trim()) && !await ask(`La minuta es de ${m.compradores.map(c => c.nombre).join(' y ')} (DNI ${dnis.join(', ')}), pero este cliente tiene DNI ${op.dni}. ¿Usarla igual?`)) return;
    m.cargado = Date.now(); m.por = S.actor;
    op.minuta = m; (pendingOps[op.id] = pendingOps[op.id] || {}).minuta = m;
    S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'con', campo: 'minuta', antes: '', despues: 'Minuta cargada' }); commit();
    if (ui.minNext === 'carta') { ui.minNext = ''; return openCarta(op); }
    openClausula(op);
  }

  /* ---- V°B° de ingreso de clientes creados por asistentes (p. ej. clientes antiguos que no estaban en el CRM) ---- */
  function marcaIngreso(op) { if (!isJefe()) op.aprob = { estado: 'pendiente', por: S.actor, nombre: fullName(S.actor), ts: Date.now() }; }
  function setAprob(o, a, txt) {
    o.aprob = a; (pendingOps[o.id] = pendingOps[o.id] || {}).aprob = a;
    S.log.push({ ts: Date.now(), usuario: S.actor, opId: o.id, etapa: 'gen', campo: 'ingreso', antes: '', despues: txt }); commit();
  }
  const ingresoBar = (o) => !pendienteIngreso(o) ? '' : o.aprob.estado === 'observado'
    ? `<div class="ev-falta ing-bar">↩<b>Ingreso observado</b> por ${esc(o.aprob.obs.por)} (${fechaHora(o.aprob.obs.ts)}): ${esc(o.aprob.obs.motivo)}<div style="margin-top:6px">Corrige los datos y vuelve a enviarlo. ${o.aprob.por === S.actor || isJefe() ? `<button class="btn sm pri" data-act="ing-reenviar" data-op="${o.id}">Reenviar para aprobación</button>` : ''}</div></div>`
    : `<div class="ev-falta ing-bar"><b>Cliente ingresado por ${esc(o.aprob.nombre || o.aprob.por)}</b> (${fechaHora(o.aprob.ts)}). Espera el V°B° de la administración: hasta entonces no aparece en las etapas, resúmenes ni reparto. Puedes ir completando sus datos.
      ${isJefe() ? `<div style="margin-top:6px"><button class="btn sm pri" data-act="ing-ok" data-op="${o.id}">Dar V°B° al ingreso</button> <button class="btn sm" data-act="ing-obs" data-op="${o.id}">↩Observar</button></div>` : ''}</div>`;
  async function ingresoOk(o) {
    if (!await ask(`Darás tu V°B° al ingreso de ${o.cliente} (${o.proyecto || '—'} ${o.unidad || ''}), registrado por ${o.aprob.nombre || o.aprob.por}. Desde ahora seguirá su proceso normal en las etapas.`, 'Dar V°B°')) return;
    setAprob(o, { ...o.aprob, estado: 'aprobado', vb: { por: S.actor, nombre: fullName(S.actor), ts: Date.now() } }, 'Ingreso aprobado');
    let msg = 'Ingreso aprobado';
    if (S.params.autoAsignar) { const plan = planAssign(new Set([o.id])).filter(p => SMART.has(p.stage)); applyPlan(plan); if (plan.length) msg += ` · asignado a ${plan[0].who} (${plan[0].por})`; } // si entra directo a Contratos, se reparte como cualquier otro
    toast(msg); render(true);
  }
  function ingresoObs(o) {
    modal({ title: `Observar ingreso · ${o.cliente}`, ok: '↩Devolver con observación', body: `<div class="form"><label>¿Qué debe corregir o confirmar ${esc(o.aprob.nombre || o.aprob.por)}?<textarea id="ing-m" placeholder="Ej.: Confirmar el precio con el estado de cuenta de Evolta"></textarea></label></div>`,
      onOk: (dlg) => { const m = dlg.querySelector('#ing-m').value.trim(); if (!m) { toast('Escribe la observación'); return false; }
        setAprob(o, { ...o.aprob, estado: 'observado', obs: { por: S.actor, ts: Date.now(), motivo: m } }, 'Ingreso observado: ' + m); toast('Devuelto con observación'); render(true); } });
  }
  function ingresoReenviar(o) { setAprob(o, { ...o.aprob, estado: 'pendiente', ts: Date.now() }, 'Ingreso reenviado para aprobación'); toast('Reenviado a la administración'); render(true); }

  async function deleteOp(id) {
    const o = getOp(id); if (!o) return;
    const nSeg = S.seguimientos.filter(s => s.opId === id).length;
    if (!await ask(`Se eliminará a ${o.cliente} (${o.id}) con sus ${nSeg} seguimientos. No se puede deshacer. ¿Continuar?`, 'Sí, eliminar')) return;
    S.ops = S.ops.filter(x => x.id !== id); delete pendingOps[id];
    const segs = S.seguimientos.filter(s => s.opId === id); S.seguimientos = S.seguimientos.filter(s => s.opId !== id);
    if (CL.enabled) { CL.deleteDoc('ops', id); cloudIds.delete(id); segs.forEach(s => { CL.deleteDoc('seguimientos', s.id); cloudSeg.delete(s.id); }); }
    S.log.push({ ts: Date.now(), usuario: S.actor, opId: id, etapa: 'gen', campo: 'cliente_baja', antes: o.cliente || '', despues: '' });
    commit(); toast('Cliente eliminado'); location.hash = '#/clientes';
  }
  async function loadEvolta(file, opId) {
    let r; toast('Leyendo el estado de cuenta…');
    try { r = await EVOLTA.fromPdf(await file.arrayBuffer()); } catch (e) { console.error(e); return toast('No se pudo leer el PDF: ' + e.message); }
    const { fields, info } = r;
    if (!fields.cliente && !fields.dni) return toast('No se encontraron datos del cliente en el PDF');
    let op = opId ? getOp(opId) : S.ops.find(o => fields.dni && String(o.dni || '').trim() === fields.dni);
    if (opId && op && fields.dni && op.dni && String(op.dni).trim() !== fields.dni && !await ask(`El PDF es del DNI ${fields.dni}, pero este cliente tiene DNI ${op.dni}. ¿Cargarlo igual?`)) return;
    if (op && !can('a_edit')) return toast(NOPERM);
    if (!op && !can('a_newop')) return toast(NOPERM);
    const keys = Object.keys(fields), lbl = (k) => FIELD_LABEL[k] || k;
    const rows = keys.map(k => ({ k, cur: op ? op[k] : undefined, nuevo: fields[k] })).filter(x => String(x.cur ?? '') !== String(x.nuevo));
    const after = { ...(op || { fechaInicio: iso(today()) }), ...fields };
    const faltan = [...FIELDS.gen, ...FIELDS.cob].filter(f => f.k !== 'observaciones' && (after[f.k] === undefined || after[f.k] === '')).map(f => f.l);
    const body = `<p>${op ? `Se actualizará <b>${esc(op.cliente)}</b> (${op.id}).` : `No hay un cliente con DNI ${esc(fields.dni || '—')}: se creará <b>${esc(fields.cliente)}</b>.`} Estado de cuenta consultado el ${fdate(info.consulta) || '—'}.</p>
      ${rows.length ? `<p class="small muted">Desmarca lo que no quieras cambiar:</p><div class="ev-tw"><table class="ev-t"><thead><tr><th></th><th>Campo</th>${op ? '<th>Ahora</th>' : ''}<th>Del PDF</th></tr></thead><tbody>${rows.map(x => `<tr><td><input type="checkbox" data-evk="${x.k}" checked></td><td>${esc(lbl(x.k))}</td>${op ? `<td class="muted">${esc(fmtVal(x.k, x.cur))}</td>` : ''}<td><b>${esc(fmtVal(x.k, x.nuevo))}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">Los datos del PDF ya coinciden con el CRM.</p>'}
      <p class="small">Además se guardan el cronograma (${info.cronograma.length} cuotas), los pagos registrados (${info.pagos.length}) y lo pagado / por pagar.</p>
      ${(() => { const rep = info.pagos.map(p => ({ p, otros: S.ops.filter(x => (!op || x.id !== op.id) && ((x.evolta || {}).pagos || []).some(q => compKey(q) && compKey(q) === compKey(p))) })).filter(x => x.otros.length);
        return rep.length ? `<div class="ev-falta" style="background:var(--rojo-bg);color:var(--rojo)"><b>Comprobante de pago repetido:</b> ${rep.map(x => `operación N° ${esc(x.p.operacion)} por ${money(x.p.monto)} (${esc(x.p.fecha || '')}) ya figura en ${x.otros.map(o => `<b>${esc(o.cliente)}</b> (${o.id})`).join(', ')}`).join(' · ')}. Revísalo antes de continuar.</div>` : ''; })()}
      ${faltan.length ? `<div class="ev-falta"><b>Quedarán por completar a mano:</b> ${faltan.map(esc).join(' · ')}</div>` : ''}`;
    modal({ title: 'Cargar estado de cuenta Evolta', ok: op ? 'Actualizar' : 'Crear cliente', body, onOk: (dlg) => {
      const pick = keys.filter(k => { const c = dlg.querySelector(`[data-evk="${k}"]`); return !c || c.checked; });
      const ev = { ...info, cargado: Date.now(), por: S.actor, campos: pick };
      if (!op) {
        const max = Math.max(0, ...S.ops.map(o => +String(o.id).replace(/\D/g, '') || 0));
        op = { id: 'OP-' + String(max + 1).padStart(4, '0') + sufOff(), fechaInicio: iso(today()) };
        pick.forEach(k => op[k] = fields[k]); op.evolta = ev; marcaIngreso(op); S.ops.push(CRM.normalize(op));
        S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'gen', campo: 'cliente', antes: '', despues: op.cliente || '' });
      } else {
        pick.forEach(k => setField(op.id, k, fields[k]));
        op.evolta = ev; (pendingOps[op.id] = pendingOps[op.id] || {}).evolta = ev;
      }
      S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'cob', campo: 'evolta', antes: '', despues: 'PDF consultado el ' + (fdate(info.consulta) || '—') });
      commit(); toast('Estado de cuenta cargado');
      const to = '#/cliente/' + op.id; if (location.hash === to) render(true); else location.hash = to;
    } });
  }

  function vCliente(id) {
    const o = getOp(id); if (!o) return `<div class="empty">Cliente no encontrado. <a href="#/clientes">Volver</a></div>`;
    const d = D.get(id);
    return `<div class="crumb muted" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span><a href="#/clientes">Clientes</a> / ${o.id}</span><details class="mas-acc"><summary class="btn sm" aria-label="Más acciones" title="Más acciones">⋯</summary><div class="menu"><button class="btn danger" data-act="op-del" data-op="${o.id}">Eliminar cliente</button></div></details></div>
    ${ingresoBar(o)}<div class="card ficha-h"><div id="f-head">${headHtml(o, d)}</div><div class="stepper" id="f-step">${stepperHtml(o, d)}</div></div>
    <div id="f-ciclo">${cicloHtml(o)}</div>
    <div id="rs-box">${resBar(o)}</div>
    <div class="ficha-grid"><div>
      ${STAGES.filter(s => verEtapa(s.key)).map(s => `<details class="sc" id="sc-${s.key}" style="--sc:${colVar(s.key)}" ${d.etapa === s.key ? 'open' : ''}><summary>${sbadge(s.key)}<span id="sh-${s.key}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${stageHead(s.key, d, o)}</span><span class="grow"></span><span class="muted small">editar ▾</span></summary>
        <div class="sc-body"><div id="g-${s.key}">${guiaHtml(o, d, s.key)}</div><div id="sk-${s.key}">${checkHtml(s.key, d, o)}</div><div id="cb-${s.key}">${stickerBar(o, d, s.key)}</div>${s.key === 'cob' ? `<div id="ev-box">${evoltaHtml(o)}</div>` : ''}${s.key === 'con' ? clauseBar(o) : ''}${(s.key === 'con' || s.key === 'for') && can('v_cargos') ? `<div class="ev-bar"><button class="btn sm" data-act="cargo-op" data-op="${o.id}">Cargo de entrega de documentos</button></div>` : ''}${s.key === 'for' ? `<div id="bf-${o.id}">${bfBar(o, d)}</div>` : ''}${s.key === 'pos' ? actaBar(o) : ''}${Object.keys(CRM.EV_TABS).filter(tk => CRM.EV_TABS[tk].stage === s.key && !(tk === 'cf' && (o.fin_tipo === 'No aplica' || o.fin_tipoSolicitud === 'MINUTA DE LEVANTAMIENTO'))).map(tk => tabHtml(o, tk)).join('')}<details class="fe" ${s.key === 'cob' && o.evolta ? 'open' : ''}><summary>Editar datos a mano</summary>${s.key === 'cob' && o.evolta ? '<p class="small muted ev-leg"><span class="sw-falta"></span> Falta completar · <em class="pdf">PDF</em> vino del estado de cuenta: corrobóralo</p>' : ''}${camposFicha(o, s.key, d, s.key === 'cob')}</details><div class="save-bar"><button class="btn pri" data-act="guardar-ficha" data-op="${o.id}">Guardar</button><span class="small muted">Cada dato se guarda solo; este botón te confirma y te dice cuánto falta.</span></div></div></details>`).join('')}
      <details class="sc" style="--sc:var(--c-jef)" ${o.evolta ? 'open' : ''}><summary><b>Datos generales y comerciales</b><span class="grow"></span><span class="muted small">editar ▾</span></summary><div class="sc-body" style="grid-template-columns:1fr">${camposFicha(o, 'gen', d, true)}</div></details>
    </div>
    <div class="card" style="position:sticky;top:70px"><div class="card-h"><h2>Seguimiento del cliente</h2></div><div class="card-b">
      <div class="qs">${['Llamada', 'WhatsApp', 'Nota'].map(t => `<button type="button" class="qb" data-act="quickseg" data-op="${o.id}" data-t="${t}"><i>${TIPO_IC[t]}</i><span>${t}</span></button>`).join('')}</div>
      <details class="qs-more"><summary>Más tipos de gestión</summary><div class="qs">${['Correo', 'Reunión', 'Trámite'].map(t => `<button type="button" class="qb" data-act="quickseg" data-op="${o.id}" data-t="${t}"><i>${TIPO_IC[t]}</i><span>${t}</span></button>`).join('')}</div></details>
      <details class="more"><summary>Escribir con más detalle</summary><form class="form" id="seg-form" data-op="${o.id}">
        <div class="row2"><label>Tipo<select name="tipo">${['Llamada', 'WhatsApp', 'Correo', 'Reunión', 'Trámite', 'Nota'].map(t => `<option>${t}</option>`).join('')}</select></label>
        <label>Etapa<select name="etapa">${STAGES.map(s => `<option value="${s.key}" ${d.etapa === s.key ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label></div>
        <label>¿Qué pasó?<textarea name="nota" required placeholder="Ej.: Se llamó al cliente, confirmó firma el viernes…"></textarea></label>
        <label>Próxima acción<input name="proxima" placeholder="Ej.: Enviar minuta a notaría"></label>
        <div class="row2"><label>Fecha compromiso<input type="date" name="fCompromiso"></label><label>Registra<input value="${esc(S.actor)}" disabled></label></div>
        <button class="btn pri" type="submit">Registrar seguimiento</button>
      </form></details><hr style="border:0;border-top:1px solid var(--line2);margin:16px 0"><div id="tl">${timelineHtml(o)}</div></div></div></div>`;
  }
  // qué le falta a la etapa para llegar al 100%, con el botón que lleva a cada cosa
  // consejo corto de qué hacer en cada paso pendiente (lenguaje simple)
  const GUIA_TIP = [[/captura de evolta/i, 'En Evolta abre la pestaña "Notaría y Kardex/Banco", toma una captura y pégala aquí con "Pegar captura": el CRM la lee y valida solo.'],
    [/expediente validado/i, 'Revisa que estén DNI, carta de aprobación y voucher; luego toca el botón y se pone la fecha de hoy.'],
    [/cl[aá]usula enviada/i, 'Genera la cláusula en la ficha del cliente (Cláusula adicional), envíala por correo y marca el paso.'],
    [/firma del cliente/i, 'Cuando el cliente devuelva el contrato firmado, marca el paso con la fecha en que firmó.'],
    [/firma del representante/i, 'Pasa el contrato al representante legal; al recibirlo firmado marca el paso.'],
    [/carta fianza o minuta/i, 'Elige "No aplica" si el cliente no tiene carta fianza ni minuta de levantamiento; si tiene, "Aplica - En curso".'],
    [/carta de aprobaci/i, 'Pide a la ejecutiva del banco la carta de aprobación y anota la fecha en que llegó.'],
    [/inicial cobrada/i, 'Se completa cuando el saldo por recibir llega a 0; recarga el Reporte de Venta de Evolta para actualizarlo.']];
  const guiaTip = (t) => { const g = GUIA_TIP.find(x => x[0].test(t)); return g ? `<span class="small muted guia-tip">${esc(g[1])}</span>` : ''; };
  function guiaHtml(o, d, k) {
    if (!d || !d.state || d.state[k] === 'porllegar') return '';
    if (k === 'fin' && o.fin_tipo === 'No aplica') return '<div class="guia ok"><b>No requiere Finanzas</b> · Contratos indicó que no aplica carta fianza ni minuta. Si cambia, edita "Carta fianza / minuta de levantamiento".</div>';
    const items = d.check[k] || [], pend = items.map((c, i) => ({ c, i })).filter(x => !x.c.done);
    const setKeys = new Set(pend.flatMap(x => Object.keys(x.c.set || {})));
    const obl = faltantes(o, d).out.filter(x => (k === 'con' ? x.k.startsWith('con_') : k === 'cob' ? !x.k.startsWith('con_') : false) && !setKeys.has(x.k));
    const c = typeof cierre === 'function' ? cierre(o, k) : null, culm = d.state[k] === 'culminada';
    const firma = culm && !pend.length && (!c || c.estado === 'observado') ? (canFirmar(o, d, k) ? 'firmar' : 'esperaFirma') : culm && c && c.estado === 'pendiente' ? 'vb' : '';
    const pf = firma ? 1 : 0, totalPasos = items.length + obl.length + pf, pct = totalPasos ? Math.round((totalPasos - pend.length - obl.length - pf) * 100 / totalPasos) : (d.progress[k] ?? 0), nombre = STAGE[k].name;
    if (!pend.length && !obl.length && !firma) return `<div class="guia ok"><b>${nombre} al 100%</b>${c && c.estado === 'aprobado' ? ' · con V°B° de jefatura' : ''}</div>`;
    const li = [...pend.map(x => `<li><span>${esc(x.c.label)}${guiaTip(x.c.label)}</span><button class="btn sm" data-act="step" data-op="${o.id}" data-s="${k}" data-i="${x.i}">${stepLabel(x.c) || 'Ver'} ›</button></li>`),
      ...obl.map(x => `<li><span>${esc(x.l)} <em class="req" title="${esc(x.por)}">obligatorio</em></span><button class="btn sm" data-act="completar" data-op="${o.id}" data-k="${x.k}">Completar ›</button></li>`),
      firma === 'firmar' ? `<li><span><b>Firmar la culminación de la etapa</b> (la jefatura dará su V°B°)</span><button class="btn sm pri" data-act="cierre-firmar" data-op="${o.id}" data-s="${k}">Firmar</button></li>` : '',
      firma === 'esperaFirma' ? `<li><span>Falta que el responsable firme la culminación de la etapa<span class="small muted guia-tip">Pídele al responsable de la etapa que entre a este cliente y toque "Firmar".</span></span></li>` : '',
      firma === 'vb' ? `<li><span>Firmado: falta el V°B° de la jefatura<span class="small muted guia-tip">${isJefe() ? 'Toca "Dar V°B°" en el cierre de la etapa (abajo) o en Mi día.' : 'Avisa a la jefatura: le aparece en Mi día, en "Cierres por dar V°B°".'}</span></span>${isJefe() ? `<button class="btn sm pri" data-act="cierre-vb" data-op="${o.id}" data-s="${k}">Dar V°B°</button>` : ''}</li>` : ''].filter(Boolean);
    return `<div class="guia"><div class="guia-h"><b>Para llegar al 100% de ${nombre} falta${li.length > 1 ? 'n' : ''} ${li.length} paso${li.length > 1 ? 's' : ''}:</b><span><button type="button" class="btn sm am-btn" data-act="ayuda-datos">¿No tienes un dato?</button> <span class="guia-pct">${pct}%</span></span></div><div class="guia-bar"><i style="width:${pct}%"></i></div><ol>${li.join('')}</ol></div>`;
  }
  function guardarFicha(id) {
    const a = document.activeElement; if (a && a.dataset && a.dataset.fk) a.dispatchEvent(new Event('change', { bubbles: true }));
    setTimeout(() => { save(); const o = getOp(id), d = D.get(id); if (!o || !d) return toast('✓ Guardado');
      const k = d.etapa === 'cerrado' ? null : d.etapa, falta = k ? (guiaHtml(o, d, k).match(/<li>/g) || []).length : 0;
      toast(k ? `✓ Guardado · ${STAGE[k].name} al ${d.progress[k] ?? 0}%${falta ? ` · te falta${falta > 1 ? 'n' : ''} ${falta} paso${falta > 1 ? 's' : ''} (mira la lista )` : ' · ¡completo!'}` : '✓ Guardado'); }, 120);
  }
  function refreshFicha(id) {
    const o = getOp(id), d = D.get(id); if (!o || !$('#f-head')) return;
    $('#f-head').innerHTML = headHtml(o, d); $('#f-step').innerHTML = stepperHtml(o, d); if ($('#f-ciclo')) $('#f-ciclo').innerHTML = cicloHtml(o); if ($('#rs-box')) $('#rs-box').innerHTML = resBar(o); $('#tl').innerHTML = timelineHtml(o);
    if ($('#ev-box')) $('#ev-box').innerHTML = evoltaHtml(o);
    Object.keys(CRM.EV_TABS).forEach(tk => { const el = $('#st-' + tk); if (el) el.outerHTML = tabStatus(o, tk); });
    const bfb = $('#bf-' + id); if (bfb) bfb.innerHTML = bfBar(o, d);
    const clr = $('#clrec-' + id); if (clr && !clr.contains(document.activeElement)) { const ab = clr.querySelector('details') && clr.querySelector('details').open; clr.innerHTML = clRecorridoHtml(o); if (ab) clr.querySelector('details').open = true; }
    STAGES.forEach(s => { if (!$('#sh-' + s.key)) return; /* etapa oculta para este usuario */ $('#sh-' + s.key).innerHTML = stageHead(s.key, d, o); const gg = $('#g-' + s.key); if (gg) gg.innerHTML = guiaHtml(o, d, s.key); $('#sk-' + s.key).innerHTML = checkHtml(s.key, d, o); const cb = $('#cb-' + s.key); if (cb) cb.innerHTML = stickerBar(o, d, s.key); });
    $$('#view [data-fk]').forEach(el => { const v = o[el.dataset.fk]; if (document.activeElement !== el) el.value = v === undefined || v === null ? '' : v; });
    refrescarRotulos(id);
    applyPerms();
  }

  /* ---- Agenda ---- */
  function agenda(u) {
    const T = iso(today());
    // bien futuro: aviso de reapertura desde 7 días antes
    const bf = rows().filter(r => r.d.state.for === 'espera' && r.o.for_bfReapertura && diff(pd(r.o.for_bfReapertura), today()) <= 7 && (!u || r.d.owner.for === u)).map(r => ({ id: 'bf-' + r.o.id, bf: true, opId: r.o.id, etapa: 'for', usuario: r.d.owner.for, fCompromiso: r.o.for_bfReapertura, proxima: 'Reabrir formalización (bien futuro)' }));
    return [...bf, ...S.seguimientos].filter(s => s.fCompromiso && !s.resuelto && (!u || s.usuario === u)).map(s => ({ ...s, cat: s.fCompromiso < T ? 'vencido' : s.fCompromiso === T ? 'hoy' : diff(pd(s.fCompromiso), today()) <= 7 ? 'semana' : 'despues' })).sort((a, b) => a.fCompromiso.localeCompare(b.fCompromiso));
  }
  function vAgenda() {
    const F = flt('agenda', { u: '' }), id = 'rg-ag';
    const build = () => {
      const items = agenda(F.u); const groups = [['vencido', 'Vencidos', 'rojo'], ['hoy', 'Para hoy', 'amar'], ['semana', 'Próximos 7 días', 'verde'], ['despues', 'Más adelante', 'gris']];
      if (!items.length) return `<div class="tw"><div class="empty">No hay seguimientos con fecha de compromiso pendientes.<br>Se crean desde la ficha de cada cliente.</div></div>`;
      return groups.map(([k, l, c]) => { const g = items.filter(i => i.cat === k); if (!g.length) return ''; return `<h2 style="margin:18px 0 8px">${l} <span class="badge ${c} plain">${g.length}</span></h2>` + tbl(id + '-' + k, [
        { h: 'Compromiso', f: i => fdate(i.fCompromiso) }, { h: 'Cliente', f: i => { const o = getOp(i.opId); return o ? opLink(o) : esc(i.opId); } }, { h: 'Etapa', f: i => STAGE[i.etapa] ? sbadge(i.etapa) : '' },
        { h: 'Responsable', f: i => userLink(i.usuario) }, { h: 'Pendiente', f: i => `${esc(i.proxima || i.nota)}` }, { h: '', cls: 'r', f: i => i.bf ? `<button class="btn sm" data-act="bf-reabrir" data-op="${i.opId}">Reabrir</button>` : `<button class="btn sm" data-act="seg-done" data-id="${i.id}">Marcar cumplido</button>` }], g); }).join('');
    };
    return `${pageHead('Agenda de seguimiento', 'Compromisos pendientes con clientes, por responsable.', '', 'Se llena cuando registras un seguimiento con <b>fecha compromiso</b>. Rojo = ya venció. Toca "Marcar cumplido" cuando lo resuelvas.')}
    <div class="filters"><select data-f="agenda" data-k="u" data-r="${id}"><option value="">Todo el equipo</option>${S.users.map(u => `<option ${F.u === u.name ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>${region(id, build)}`;
  }

  /* ---- Configuración ---- */
  function vConfig() {
    const P = S.params, pf = (k, l, h) => `<label class="f">${l}<input type="number" min="0" value="${P[k]}" data-pk="${k}"><span class="small">${h}</span></label>`;
    return `${pageHead('Configuración', 'Permisos, plazos, equipo y datos.')}
    ${isAdmin() ? permsPanel() : ''}
    <div class="grid two" style="margin-top:14px">
      <div class="card"><div class="card-h"><h2>Plazos (SLA)</h2></div><div class="card-b f-grid" style="grid-template-columns:1fr 1fr">${pf('plazo', 'Plazo objetivo de atención (días)', 'Contratos: desde validación')}${pf('anticipo', 'Días de anticipación (por vencer)', 'Alerta amarilla')}${pf('slaCF', 'SLA carta fianza (días)', 'Desde solicitud')}${pf('slaMin', 'SLA minuta de levantamiento (días)', 'Desde desembolso')}${pf('slaNot', 'SLA trámite notarial (días)', 'Desde ingreso a notaría')}${pf('metaEficacia', 'Meta de eficacia (%)', 'Cerrados ÷ trabajados')}${pf('metaEficiencia', 'Meta de eficiencia (%)', 'Cerrados dentro del plazo')}${pf('metaSemana', 'Meta de cierres por semana', 'Procesos de toda el área')}${pf('metaDia', 'Meta de acciones por día', 'Por persona (Mi día)')}${pf('diasDesemb', 'Días estimados del ingreso al desembolso', 'Para proyectar ingresos si no hay fecha programada')}${pf('topeCarga', 'Reparto en Contratos: tope de diferencia de carga', 'Si el dueño del proyecto tiene esta cantidad más que el otro, pasa al otro')}${pf('autoAsignar', 'Asignar solo al llegar a Contratos (1 = sí, 0 = no)', 'Según proyectos a cargo y carga')}${pf('minInactivo', 'Cerrar sesión tras minutos sin uso', 'Seguridad: avisa 1 minuto antes. 0 = nunca')}</div></div>
      ${can('a_params') ? `<div class="card"><div class="card-h"><h2>Unir dos proyectos</h2></div><div class="card-b"><p class="small muted" style="margin-top:0">Si un proyecto está repetido con otro nombre (por ejemplo <b>ALBORADA</b> y <b>ALBORADA I</b>), pasa todos sus clientes al proyecto correcto para que quede uno solo. Antes de aplicar se muestra qué cambia y se descarga un respaldo. No se toca el avance de los clientes.</p><button class="btn" data-act="proy-unir">Unir proyectos…</button></div></div>` : ''}
      <div class="card"><div class="card-h"><h2>Empresa por proyecto</h2></div><div class="card-b"><p class="small muted" style="margin-top:0">Escribe una vez la razón social de cada proyecto y todos sus clientes la toman (en la ficha, en el Resumen de operaciones y en el Excel).</p>
        <div class="f-grid" style="grid-template-columns:1fr 1.6fr">${uniq(o => o.proyecto).map(p => `<span class="small" style="align-self:center"><b>${esc(p)}</b></span><input list="dl-empresa" data-emp="${esc(p)}" value="${esc(empEnProy(p))}" placeholder="Ej.: MG PROYECTO 22 S.A.C." ${can('a_params') ? '' : 'disabled'}>`).join('')}</div></div></div>
      <div class="card"><div class="card-h"><h2>Dirección oficial de cada proyecto</h2></div><div class="card-b"><p class="small muted" style="margin-top:0">Se usa en la carta notarial. Escríbela como debe salir en la carta (la dirección municipal, no la del lote que trae la minuta).</p>
        <div class="f-grid" style="grid-template-columns:1fr 2.4fr">${uniq(o => o.proyecto).map(p => `<span class="small" style="align-self:center"><b>${esc(p)}</b></span><input data-pdir="${esc(p)}" value="${esc(dirEnProy(p))}" placeholder="Ej.: Av. La Paz N° 839, Distrito de San Miguel, Provincia y Departamento de Lima" ${can('a_params') ? '' : 'disabled'}>`).join('')}</div></div></div>
      <div class="card"><div class="card-h"><h2>Datos</h2></div><div class="card-b" style="display:grid;gap:10px">
        <div><button class="btn pri" data-act="export-xlsx">Exportar a Excel (por etapa y por usuario)</button></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><button class="btn pri" data-act="respaldo-completo">Descargar respaldo completo</button><button class="btn" data-act="respaldo-drive">Guardar en Google Drive</button><label class="btn">Restaurar desde respaldo<input type="file" accept=".json,application/json" id="restaurar-file" hidden></label> <span class="small muted">${(S.params.ultimoRespaldo || {}).fecha ? `Último: ${fdate(S.params.ultimoRespaldo.fecha)} · ${esc(S.params.ultimoRespaldo.por || '')}` : 'Aún no hay respaldo'} · se recomienda cada quincena (días 1 y 16)</span></div>
        <div style="margin-top:8px"><button class="btn" data-act="export-json">Descargar respaldo (.json)</button> <button class="btn" data-act="export-js">Descargar datos para el repositorio (operaciones.js)</button></div>
        <div><button class="btn" data-act="import">Importar Excel original o respaldo…</button><input type="file" id="file" accept=".xlsx,.xlsm,.json" hidden></div>
        <div><button class="btn danger" data-act="reset">Volver a los datos del repositorio</button></div>
        <p class="small muted" style="margin:0">Los cambios se guardan en este navegador. Para compartirlos con el equipo, descarga <b>operaciones.js</b> y súbelo a la carpeta <code>data/</code> del repositorio (ver README).</p></div></div>
    </div>
    <div class="card" style="margin-top:14px"><div class="card-h"><h2>Equipo</h2><button class="btn sm pri" data-act="user-add">+ Agregar usuario</button></div><div class="card-b">${usersTable()}</div></div>`;
  }


  function permsPanel() {
    const people = S.users.filter(u => !u.admin);
    if (!ui.permU || !people.find(u => u.name === ui.permU)) ui.permU = people[0] && people[0].name;
    const sel = ui.permU;
    const sw = (g) => PERMS.filter(p => p.g === g).map(p => `<label class="sw"><input type="checkbox" data-perm="${p.k}" data-u="${esc(sel)}" ${can(p.k, sel) ? 'checked' : ''}><span class="knob"></span><span class="swl">${p.l}</span></label>`).join('');
    return `<div class="card perms"><div class="card-h"><h2>Permisos: qué puede ver y usar cada persona ${tip('Apaga un botón o una pantalla y esa persona deja de verlo. Tú, como administrador, siempre tienes todo.')}</h2></div><div class="card-b">
      ${people.length ? `<div class="chips" style="margin-bottom:12px">${people.map(u => `<button class="chipb ${u.name === sel ? 'on' : ''}" data-act="perm-user" data-u="${esc(u.name)}">${esc(u.name.split(' ').slice(0, 2).join(' '))}</button>`).join('')}</div>
      <div class="tpls"><span class="small muted">Plantillas rápidas:</span> <button class="btn sm" data-act="perm-tpl" data-val="view">Solo consulta</button> <button class="btn sm" data-act="perm-tpl" data-val="ops">Operativo</button> <button class="btn sm" data-act="perm-tpl" data-val="all">Todo</button> <button class="btn sm" data-act="perm-try">Probar como ${esc(sel.split(' ')[0])}</button></div>
      <h3 style="margin:14px 0 6px">Etapas que puede ver ${tip('Las etapas apagadas no aparecen en su menú ni en la ficha del cliente. Los datos generales del cliente siempre se ven.')}</h3>
      <div class="tpls" style="margin-bottom:8px"><button class="btn sm" data-act="perm-etapas" data-val="propia">Solo su etapa (${esc(STAGE[(user(sel) || {}).stage] ? STAGE[user(sel).stage].name : '—')})</button> <button class="btn sm" data-act="perm-etapas" data-val="todas">Todas</button></div>
      <div class="switches">${sw('e')}</div>
      <h3 style="margin:14px 0 6px">Pantallas</h3><div class="switches">${sw('v')}</div><h3 style="margin:14px 0 6px">Botones</h3><div class="switches">${sw('a')}</div>
      <p class="small muted" style="margin:8px 0 0">“Marcar pasos a mano” está apagado para todos: los pasos se marcan solos cuando la persona completa los datos. Actívalo solo como excepción. Tú, como administradora, siempre puedes marcarlos.</p>` : '<div class="empty">Agrega usuarios en Equipo para darles permisos.</div>'}
      ${CL.enabled ? '<p class="small muted" style="margin:14px 0 0">En modo nube, el acceso lo protege el correo y la contraseña de cada persona.</p><!--' : ''}<hr style="border:0;border-top:1px solid var(--line2);margin:16px 0"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><b>PIN de administrador:</b> ${S.adminPin ? '<span class="badge verde">Activado</span> <button class="btn sm" data-act="pin-set">Cambiar PIN</button> <button class="btn sm danger" data-act="pin-clear">Quitar PIN</button>' : '<span class="badge amar">Sin PIN</span> <button class="btn sm pri" data-act="pin-set">Crear PIN</button>'}</div>
      <p class="small muted" style="margin:8px 0 0">El PIN protege la cuenta de administrador al cambiar de usuario. Es una barrera de uso, no seguridad bancaria: los datos viven en el navegador y en el repositorio.</p>${CL.enabled ? '-->' : ''}</div></div>`;
  }
  function setPin() {
    modal({ title: 'PIN de administrador', ok: 'Guardar PIN', body: '<div class="form"><label>Nuevo PIN (4 a 8 números)<input id="pin1" type="password" inputmode="numeric" autocomplete="off"></label><label>Repítelo<input id="pin2" type="password" inputmode="numeric" autocomplete="off"></label></div>',
      onOk: (dlg) => { const a1 = dlg.querySelector('#pin1').value, a2 = dlg.querySelector('#pin2').value; if (!/^\d{4,8}$/.test(a1)) { toast('Usa de 4 a 8 números'); return false; } if (a1 !== a2) { toast('Los PIN no coinciden'); return false; } S.adminPin = hashPin(a1); setAdminSession(true); save(); toast('PIN guardado'); render(true); } });
  }
  function setPerm(u, k, v) { S.perms[u] = { ...(S.perms[u] || {}), [k]: v }; S.log.push({ ts: Date.now(), usuario: S.actor, opId: '—', etapa: 'gen', campo: 'permiso', antes: u + ' · ' + k, despues: v ? 'Activado' : 'Desactivado' }); save(); }
  function applyPerms() {
    $$('[data-act]').forEach(el => { const k = ACT_PERM[el.dataset.act]; if (k && el.dataset.act !== 'step') el.hidden = !can(k); });
    $$('#view [data-fk]').forEach(el => el.disabled = !can('a_edit'));
    $$('#view [data-pk], #view [data-pt]').forEach(el => el.disabled = !can('a_params'));
    const f = $('#seg-form'); if (f) f.closest('details').hidden = !can('a_seg');
    $$('#view .chk li.tap').forEach(li => li.classList.toggle('ro', !can('a_edit')));
    if (CL.enabled) $$('[data-act=reset],[data-act=export-js],[data-act=dismiss-banner]').forEach(el => el.hidden = true);
    const fab = $('#fab'); if (fab) fab.hidden = !(can('a_seg') || can('a_newop'));
  }

  /* ---- Actividad por colaborador ---- */
  function vActividad() {
    const F = flt('actividad', { u: '', tipo: '', desde: '', hasta: '' }), id = 'rg-actv';
    const inRange = (ts) => !(F.desde && ts < new Date(F.desde + 'T00:00:00').getTime()) && !(F.hasta && ts > new Date(F.hasta + 'T23:59:59').getTime());
    const build = () => {
      const base = (n) => activityOf(n).filter(a => inRange(a.ts));
      const items = base(F.u).filter(a => !F.tipo || (F.tipo === 'cambio' ? a.tipo === 'Cambio' : a.tipo !== 'Cambio'));
      const sum = S.users.filter(u => !F.u || u.name === F.u).map(u => { const its = base(u.name); return { u, cambios: its.filter(a => a.tipo === 'Cambio').length, seg: its.filter(a => a.tipo !== 'Cambio').length, exp: new Set(its.map(a => a.op)).size, ult: its[0] ? its[0].ts : 0, pend: S.seguimientos.filter(s => s.usuario === u.name && !s.resuelto).length }; });
      return `<h2 style="margin:6px 0 8px">Resumen por colaborador</h2>` + tbl(id + '-sum', [
        { h: 'Colaborador', f: r => userLink(r.u.name), s: r => r.u.name }, { h: 'Etapa', f: r => r.u.stage === JEFATURA ? 'Jefatura' : sbadge(r.u.stage), s: r => r.u.stage },
        { h: 'Cambios', cls: 'r', f: r => r.cambios, s: r => r.cambios }, { h: 'Seguimientos', cls: 'r', f: r => r.seg, s: r => r.seg },
        { h: 'Total', cls: 'r', f: r => `<b>${r.cambios + r.seg}</b>`, s: r => r.cambios + r.seg }, { h: 'Expedientes', cls: 'r', f: r => r.exp, s: r => r.exp },
        { h: 'Pendientes', cls: 'r', f: r => r.pend, s: r => r.pend }, { h: 'Última actividad', f: r => r.ult ? new Date(r.ult).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '<span class="muted">—</span>', s: r => r.ult }], sum)
        + `<h2 style="margin:22px 0 8px">Detalle de acciones <span class="muted small">(${items.length}${items.length > 300 ? ', se muestran 300' : ''})</span></h2>`
        + tbl(id + '-det', activityCols(true), items.slice(0, 300), 'Aún no hay acciones registradas en este rango. Cada cambio de datos o seguimiento aparecerá aquí con el nombre de quien lo hizo.');
    };
    return `${pageHead('Actividad del equipo', 'Qué acciones realizó cada colaborador, cuándo y sobre qué expediente.', `<button class="btn" data-act="export-xlsx">Descargar Excel</button>`, 'Aquí queda el rastro de lo que hizo cada colaborador: cambios de datos y seguimientos registrados, con fecha y cliente.')}
    <div class="filters"><select data-f="actividad" data-k="u" data-r="${id}"><option value="">Todos los colaboradores</option>${S.users.map(u => `<option ${F.u === u.name ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
      <select data-f="actividad" data-k="tipo" data-r="${id}"><option value="">Cambios y seguimientos</option><option value="cambio" ${F.tipo === 'cambio' ? 'selected' : ''}>Solo cambios de datos</option><option value="seg" ${F.tipo === 'seg' ? 'selected' : ''}>Solo seguimientos</option></select>
      <label class="small muted">Desde <input type="date" value="${esc(F.desde)}" data-f="actividad" data-k="desde" data-r="${id}"></label>
      <label class="small muted">Hasta <input type="date" value="${esc(F.hasta)}" data-f="actividad" data-k="hasta" data-r="${id}"></label></div>
    ${region(id, build)}`;
  }

  /* ---- Gestión de usuarios ---- */
  const proyDe = (dlg) => { const p = $$('[data-proy]', dlg).filter(c => c.checked).map(c => c.value); return p.length ? p : undefined; };
  function userForm(u) {
    return `<div class="form"><label>Nombre (cómo aparece en el CRM)<input id="u-n" value="${esc(u ? u.name : '')}"></label><label>Nombre completo (para firmas y constancias)<input id="u-fn" value="${esc(u ? u.full || '' : '')}" placeholder="Nombres y apellidos"></label><label>Rol / cargo<input id="u-r" value="${esc(u ? u.rol || '' : '')}" placeholder="Ej.: Asistente Legal"></label>
      <label>Etapa en la que trabaja<select id="u-s">${STAGES.map(s => `<option value="${s.key}" ${u && u.stage === s.key ? 'selected' : ''}>${s.n}. ${s.name}</option>`).join('')}<option value="${JEFATURA}" ${u && u.stage === JEFATURA ? 'selected' : ''}>Jefatura (supervisa todo)</option></select></label>
      <div class="f"><span>Proyectos a cargo <span class="muted">(reparto automático: estos proyectos se le asignan primero)</span></span><div class="chips" style="flex-wrap:wrap">${uniq(o => o.proyecto).map(p => `<label class="chipb"><input type="checkbox" data-proy value="${esc(p)}" ${u && (u.proyectos || []).includes(p) ? 'checked' : ''}> ${esc(p)}</label>`).join('')}</div></div>
      <label>Correo de acceso${CL.enabled ? ' (obligatorio)' : ' (opcional)'}<input id="u-e" type="email" value="${esc(u ? u.email || '' : '')}" placeholder="nombre@correo.com"></label>
      <label class="swrow"><input type="checkbox" id="u-a" ${u && u.admin ? 'checked' : ''}> Es administrador (da y quita permisos)</label></div>`;
  }
  function addUser() {
    modal({ title: 'Agregar usuario', body: userForm(null), ok: 'Agregar', onOk: (dlg) => {
      const n = dlg.querySelector('#u-n').value.trim(), s = dlg.querySelector('#u-s').value;
      if (!n) { toast('Escribe el nombre'); return false; } if (user(n)) { toast('Ya existe un usuario con ese nombre'); return false; }
      const em = dlg.querySelector('#u-e').value.trim().toLowerCase();
      if (CL.enabled && !/^\S+@\S+\.\S+$/.test(em)) { toast('Escribe un correo válido'); return false; }
      if (em && S.users.some(x => (x.email || '').toLowerCase() === em)) { toast('Ese correo ya está en el equipo'); return false; }
      S.users.push({ name: n, full: dlg.querySelector('#u-fn').value.trim() || undefined, proyectos: proyDe(dlg), stage: s, rol: dlg.querySelector('#u-r').value.trim() || (STAGE[s] ? STAGE[s].rol : 'Jefatura'), admin: dlg.querySelector('#u-a').checked || undefined, email: em || undefined });
      if (CL.enabled) { const pw = Math.random().toString(36).slice(2) + 'Aa1!' + Math.random().toString(36).slice(2); CL.createAccount(em, pw).catch(x => { if (x.code !== 'auth/email-already-in-use') throw x; }).then(() => CL.reset(em)).then(() => toast('Se envió un correo a ' + em + ' para crear su contraseña')).catch(x => toast('Usuario agregado, pero no se pudo crear la cuenta: ' + (x.code || x.message))); }
      S.log.push({ ts: Date.now(), usuario: S.actor, opId: '—', etapa: 'gen', campo: 'usuario_alta', antes: '', despues: n }); save(); toast('Usuario agregado'); render(true); } });
  }
  function editUser(name) {
    const u = user(name); if (!u) return;
    modal({ title: 'Editar usuario', body: userForm(u) + `<p class="small muted">Si cambias el nombre, se actualiza en los expedientes y en el historial. Si cambias la etapa, sus expedientes de la etapa anterior siguen a su nombre.</p>`, ok: 'Guardar', onOk: (dlg) => {
      const n = dlg.querySelector('#u-n').value.trim(), s = dlg.querySelector('#u-s').value;
      if (!n) { toast('Escribe el nombre'); return false; } if (n !== u.name && user(n)) { toast('Ya existe un usuario con ese nombre'); return false; }
      const em2 = dlg.querySelector('#u-e').value.trim().toLowerCase(); if (CL.enabled && !/^\S+@\S+\.\S+$/.test(em2)) { toast('Escribe un correo válido'); return false; }
      if (n !== u.name) {
        STAGES.forEach(st => { if (st.ownerKey) S.ops.forEach(o => { if (o[st.ownerKey] === u.name) { o[st.ownerKey] = n; (pendingOps[o.id] = pendingOps[o.id] || {})[st.ownerKey] = n; } }); });
        S.seguimientos.forEach(x => { if (x.usuario === u.name) { x.usuario = n; if (CL.enabled) CL.updateDoc('seguimientos', x.id, { usuario: n }); } });
        S.log.forEach(x => { if (x.usuario === u.name) x.usuario = n; });
        u.antes = [...new Set([...(u.antes || []), u.name])]; // en la nube el historial no se reescribe: se reconoce por el nombre anterior
        if (S.perms[u.name]) { S.perms[n] = S.perms[u.name]; delete S.perms[u.name]; }
        if (S.actor === u.name) S.actor = n;
        S.log.push({ ts: Date.now(), usuario: n, opId: '—', etapa: 'gen', campo: 'usuario_nombre', antes: u.name, despues: n });
      }
      const adm = dlg.querySelector('#u-a').checked; if (u.admin && !adm && S.users.filter(x => x.admin).length < 2) { toast('Debe quedar al menos un administrador'); return false; }
      u.name = n; u.full = dlg.querySelector('#u-fn').value.trim() || undefined; u.proyectos = proyDe(dlg); u.stage = s; u.rol = dlg.querySelector('#u-r').value.trim(); u.admin = adm || undefined; u.email = em2 || undefined; commit(); toast('Usuario actualizado'); render(true); } });
  }
  function removeUser(name) {
    const u = user(name); if (!u) return;
    if (u.admin && S.users.filter(x => x.admin).length < 2) return toast('Debe quedar al menos un administrador');
    const k = u.stage, st = STAGE[k];
    const enCurso = st && st.ownerKey ? rows().filter(r => r.d.owner[k] === name && r.d.state[k] === 'actual').length : 0;
    const otros = S.users.filter(x => x.stage === k && x.name !== name);
    modal({ title: `Quitar a ${name}`, ok: 'Quitar usuario', body: `<p>${enCurso ? `Tiene <b>${enCurso}</b> expedientes en curso en ${st.name}.` : 'No tiene expedientes en curso.'} Su historial de acciones se conserva.</p>
      ${enCurso ? `<div class="form"><label>¿Qué hacemos con sus expedientes en curso?<select id="rm-mode"><option value="keep">Dejarlos a su nombre</option><option value="none">Pasarlos a "Sin asignar"</option>${otros.map(o => `<option value="${esc(o.name)}">Reasignar a ${esc(o.name)}</option>`).join('')}</select></label></div>` : ''}`,
      onOk: (dlg) => {
        const mode = dlg.querySelector('#rm-mode') ? dlg.querySelector('#rm-mode').value : 'keep';
        if (mode !== 'keep' && enCurso) rows().filter(r => r.d.owner[k] === name && r.d.state[k] === 'actual').forEach(r => setField(r.o.id, st.ownerKey, mode === 'none' ? '' : mode));
        S.users = S.users.filter(x => x.name !== name); delete S.perms[name]; if (S.actor === name) S.actor = S.users[0] && S.users[0].name;
        S.log.push({ ts: Date.now(), usuario: S.actor, opId: '—', etapa: 'gen', campo: 'usuario_baja', antes: name, despues: '' }); commit(); toast('Usuario quitado'); render(true); } });
  }

  /* ---- Ayuda ---- */
  /* Manual paso a paso: mapa del proceso, flujograma del día y un flujograma por etapa.
     Los pasos siguen el checklist de cada etapa; "Lo que registras" sale de FIELDS. Un nodo {q,si,no} es una decisión. */
  const MAN_COL = { cob: '#FFC53D', con: '#FF6B57', fin: '#3DD6A3', for: '#B79CFF', pos: '#FF9F43', gen: '#5A4A50' };
  const MANUAL_INICIO = [
    ['Entra', 'Correo Gmail y contraseña. Es personal.'],
    ['Mi día', 'Tus expedientes, del más urgente al menos urgente.'],
    ['Abre al cliente', 'Toca su nombre o búscalo por DNI o unidad.'],
    ['Completa los datos', 'Cada paso se marca solo al tener su dato.'],
    ['Anota la gestión', 'Qué pasó, próxima acción y fecha compromiso.'],
    ['Cierra la etapa', 'Firma, V°B° de la jefatura y constancia.'],
    ['Sal', 'Toca Salir. Se cierra solo a los 15 min.']
  ];
  const MANUAL = {
    cob: { termina: 'Inicial en S/ 0',
      flujo: ['Toma el expediente', 'Carta de aprobación y vencimiento', 'Inicio de la cobranza', 'Actualiza la inicial por recibir', { q: '¿Inicial en S/ 0?', si: 'Registra la culminación: pasa a Contratos', no: 'Sigue el cobro y anota la gestión' }],
      pasos: ['El expediente queda a tu nombre y aparece en tu Mi día; la fecha de inicio de la cobranza se anota sola.', 'Registra la fecha de la carta de aprobación del banco y su fecha de vencimiento, tal como figura en el documento del banco.', 'Cada vez que el cliente paga, actualiza el monto de la inicial por recibir y anota la gestión en el seguimiento.', 'Cuando la inicial por recibir llegue a S/ 0, marca "Inicial cobrada": la fecha de culminación se anota sola y el expediente pasa a Contratos.'],
      tools: ['Cargar estado de cuenta (PDF Evolta): llena los datos solo. Revisa que coincidan con Evolta.'] },
    con: { termina: 'Firmas del cliente y del representante',
      flujo: ['Toma y valida documentos', 'Envía la cláusula digital', 'Documentos a notaría e inicio de firmas', 'Notaría y Kardex: coteja con Evolta', 'Cheque y estado del kardex', { q: '¿Firmaron cliente y representante?', si: 'Datos a Evolta: pasa a Finanzas', no: 'Coordina las firmas y anota la gestión' }],
      pasos: ['Registra la fecha de validación de la documentación.', 'Indica si el expediente requiere carta fianza o minuta de levantamiento (Finanzas).', 'Envía la cláusula digital al cliente y marca "Cláusula enviada".', 'Pega la captura de Evolta (Notaría y Kardex/Banco): el CRM llena los datos y te avisa si algo no coincide. En el mismo cuadro anota el abogado y el control de Evolta (documentos a notaría, cheque, kardex y datos ingresados).', 'Registra la fecha de firma del cliente y la del representante legal.'],
      tools: ['Generar cláusula adicional (Word) a partir de la minuta en PDF.', 'Cotejar con Evolta en Notaría y Kardex/Banco: subes la captura y el CRM compara.'] },
    fin: { termina: 'Carta emitida, minuta firmada o "No aplica"',
      flujo: [{ q: '¿Aplica carta fianza o minuta?', si: 'Continúa con la solicitud', no: 'Marca "No aplica": pasa a Formalización' }, 'Toma como responsable de valorados', 'Solicitud al banco', 'Emisión: banco, monto y N° (coteja con Evolta)', 'Registra el desembolso', { q: '¿Carta vigente o devuelta?', si: 'Etapa saneada', no: 'Renuévala antes del vencimiento' }],
      pasos: ['Registra la fecha de solicitud al banco.', 'Registra la emisión de la carta fianza con banco, monto y número, y su fecha de vencimiento.', 'Registra la fecha de desembolso.', 'Mantén la carta al día en la pantalla Cartas fianza: renuévala antes de que venza o regístrala como devuelta.'],
      tools: ['Cotejar con Evolta en Carta Fianza: banco, monto y N° frente a la captura.', 'Pantalla Cartas fianza: vencimientos, renovar, devolver y descarga en Excel.'] },
    for: { termina: 'Independización registrada',
      flujo: ['Toma y registra el inicio', { q: '¿Aplica levantamiento de hipoteca?', si: 'Registra la firma de la minuta', no: 'Sigue al ingreso a notaría' }, 'Ingreso a notaría', 'Inscripción SUNARP: estado, código y título', 'Gastos notariales y registrales', 'Copia simple SUNARP cargada en Evolta', 'Independización: pasa a Postventa'],
      pasos: ['Registra la fecha de ingreso a notaría.', 'Sigue la inscripción en SUNARP en la pantalla Inscripciones: estado, código, número de título y observaciones.', 'Registra la fecha de inscripción registral y la de independización: el expediente pasa a Postventa.', 'Carga en Evolta la copia simple que emite SUNARP, con su número de título, y márcala como "Cargada".'],
      tools: ['Pantalla Inscripciones: estado, código y título de todos tus expedientes en una sola lista.'] },
    pos: { termina: 'Unidad entregada',
      flujo: ['Marca "Derivado a postventa"', 'Coordina la entrega con el cliente', 'Genera el acta de entrega', 'Marca "Unidad entregada": operación cerrada'],
      pasos: ['Recibe el expediente derivado y márcalo como "Derivado a postventa".', 'Coordina con el cliente la fecha y hora de entrega de la unidad.', 'Genera el acta de entrega desde la ficha: ya viene llena con los datos del cliente.', 'Marca "Unidad entregada": la operación queda cerrada.'],
      tools: ['Generador de actas, dentro de la etapa Postventa.'] }
  };
  const MANUAL_CSS = `.mn{--ink:#22181C;--soft:#5A4A50;--paper:#FFFDF8;--line:#EADFD3;background:var(--paper);color:var(--ink);font-family:'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.55;border-radius:14px;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.mn *{box-sizing:border-box}.mn p,.mn li{text-align:justify;hyphens:auto}
.mn-hero{background:var(--ink);color:#FFF3E3;padding:26px 28px;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
.mn-hero h2{margin:0;font-size:26px;line-height:1.15}.mn-hero p{margin:6px 0 0;color:#E9D9C8;text-align:left}
.mn-dots{display:flex;gap:8px}.mn-dots i{width:22px;height:22px;border-radius:50%}
.mn-sec{padding:20px 28px}.mn-sec+.mn-sec{border-top:1px solid var(--line)}
.mn-h{margin:0 0 12px;font-size:18px;display:flex;align-items:center;gap:10px}.mn-h::before{content:"";width:6px;height:20px;border-radius:3px;background:var(--c,var(--ink))}
.mn-map{display:flex;flex-wrap:wrap;align-items:stretch;gap:8px}
.mn-st{flex:1 1 150px;min-width:0;background:var(--c);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:4px}
.mn-st .n{font-size:28px;font-weight:900;line-height:1}.mn-st b{font-size:15px}.mn-st small{font-size:12px;color:var(--ink);opacity:.8}.mn-st em{font-style:normal;font-size:12px;border-top:1px dashed rgba(34,24,28,.35);padding-top:6px;margin-top:auto}
.mn-ar{align-self:center;font-size:22px;font-weight:900;color:var(--soft)}
.mn-flow{display:flex;flex-wrap:wrap;align-items:stretch;gap:10px 4px}
.mn-node{flex:0 1 150px;min-width:0;background:#fff;border:2px solid var(--c);border-radius:12px;padding:10px 12px;font-size:13px;line-height:1.35;display:flex;flex-direction:column;gap:6px}
.mn-node .k{width:24px;height:24px;border-radius:50%;background:var(--c);color:var(--ink);font-weight:800;font-size:12px;display:grid;place-items:center}
.mn-node.q{flex-basis:220px;border-style:dashed;background:color-mix(in srgb,var(--c) 16%,#fff)}
.mn-node.q .k{border-radius:4px;transform:rotate(45deg)}.mn-node.q .k span{transform:rotate(-45deg)}
.mn-br{display:grid;gap:4px;font-size:12px}.mn-br span{padding:3px 8px;border-radius:8px;background:#fff;border:1px solid var(--line)}.mn-br b{color:var(--soft)}
.mn-node small{color:var(--soft);text-align:left}
.mn-fa{align-self:center;color:var(--c);font-size:20px;font-weight:900;padding:0 2px}
.mn-stage{border-top:1px solid var(--line);break-inside:avoid-page}
.mn-band{background:var(--c);padding:16px 28px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.mn-band .n{font-size:44px;font-weight:900;line-height:1}.mn-band h3{margin:0;font-size:22px}.mn-band p{margin:2px 0 0;font-size:13px;text-align:left}
.mn-band .who{margin-left:auto;background:rgba(255,255,255,.55);border-radius:999px;padding:6px 14px;font-weight:700;font-size:13px}
.mn-body{padding:18px 28px;display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:20px}
.mn-body h4{margin:0 0 8px;font-size:14px;text-transform:uppercase;letter-spacing:.06em;color:var(--soft)}
.mn-ol{margin:0;padding-left:20px}.mn-ol li{margin:4px 0}.mn-ol li::marker{font-weight:800;color:var(--soft)}
.mn-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}.mn-chips span{font-size:12px;background:color-mix(in srgb,var(--c) 22%,#fff);border-radius:999px;padding:3px 10px}
.mn-tool{display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:6px 0}.mn-tool::before{content:"✦";color:var(--soft)}
.mn-full{grid-column:1/-1}
.mn-reg{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}.mn-reg div{border-left:4px solid var(--c);padding:6px 12px}.mn-reg b{display:block}.mn-reg p{margin:2px 0 0;font-size:13px}
@media (max-width:700px){.mn-body{grid-template-columns:1fr}.mn-ar{display:none}.mn-sec,.mn-band,.mn-body{padding-left:16px;padding-right:16px}}
@media print{.mn{border-radius:0}.mn-node,.mn-st{break-inside:avoid}}`;
  function manualHtml(print) {
    const etapas = STAGES.filter(s => print || verEtapa(s.key));
    const quien = (k) => { const corto = (n) => { const w = n.split(' '); return w.length > 2 ? w.slice(0, -1).join(' ') : w[0]; }; const ns = S.users.filter(u => u.stage === k).map(u => corto(u.name)); return ns.length ? (ns.length > 1 ? ns.slice(0, -1).join(', ') + ' y ' + ns[ns.length - 1] : ns[0]) : (STAGE[k].fixedOwner || '').split(' ')[0]; };
    const flujo = (xs, c) => '<div class="mn-flow" style="--c:' + c + '">' + xs.map((x, i) => (i ? '<span class="mn-fa">➜</span>' : '') + (typeof x === 'string'
      ? '<div class="mn-node"><span class="k">' + (i + 1) + '</span>' + esc(x) + '</div>'
      : Array.isArray(x) ? '<div class="mn-node"><span class="k">' + (i + 1) + '</span><b>' + esc(x[0]) + '</b><small>' + esc(x[1]) + '</small></div>'
      : '<div class="mn-node q"><span class="k"><span>?</span></span><b>' + esc(x.q) + '</b><div class="mn-br"><span><b>Sí:</b> ' + esc(x.si) + '</span><span><b>No:</b> ' + esc(x.no) + '</span></div></div>')).join('') + '</div>';
    const cierre = flujo(['Todos los pasos en verde', 'Firmas la culminación', 'La jefatura da su V°B°', 'Descargas la constancia PDF'], MAN_COL.gen);
    return '<div class="mn"><style>' + MANUAL_CSS + '</style>'
      + '<div class="mn-hero"><div><h2>Manual del CRM · Contratos y Cobranzas</h2><p>Cómo trabaja cada etapa, paso a paso, y qué se registra.</p></div><div class="mn-dots">' + STAGES.map(s => '<i style="background:' + MAN_COL[s.key] + '"></i>').join('') + '</div></div>'
      + '<div class="mn-sec"><h3 class="mn-h">Mapa del proceso</h3><div class="mn-map">' + STAGES.map((s, i) => (i ? '<span class="mn-ar">➜</span>' : '') + '<div class="mn-st" style="--c:' + MAN_COL[s.key] + '"><span class="n">' + s.n + '</span><b>' + esc(s.name) + '</b><small>' + esc(quien(s.key) || s.rol) + '</small><em>Termina: ' + esc(MANUAL[s.key].termina) + '</em></div>').join('') + '</div>'
      + '<p style="margin:12px 0 0">Cada cliente recorre las cinco etapas en este orden. Cuando una etapa se completa, el CRM pasa el expediente solo a la siguiente y lo muestra en el Mi día de su responsable.</p></div>'
      + '<div class="mn-sec"><h3 class="mn-h">Tu día en el CRM</h3>' + flujo(MANUAL_INICIO, MAN_COL.con) + '</div>'
      + etapas.map(s => { const c = MAN_COL[s.key], m = MANUAL[s.key];
        return '<section class="mn-stage" style="--c:' + c + '"><div class="mn-band"><span class="n">' + s.n + '</span><div><h3>' + esc(s.name) + '</h3><p>' + esc(s.desc) + '</p></div><span class="who">' + esc(quien(s.key) || s.rol) + '</span></div>'
          + '<div class="mn-body"><div class="mn-full"><h4>Flujograma</h4>' + flujo(m.flujo, c) + '</div>'
          + '<div><h4>Paso a paso</h4><ol class="mn-ol">' + m.pasos.map(p => '<li>' + esc(p) + '</li>').join('') + '</ol></div>'
          + '<div><h4>Lo que registras</h4><div class="mn-chips">' + (FIELDS[s.key] || []).map(f => '<span>' + esc(f.l) + '</span>').join('') + '</div><h4>Herramientas</h4>' + m.tools.map(t => '<div class="mn-tool">' + esc(t) + '</div>').join('') + '</div>'
          + '<div class="mn-full"><h4>Para cerrar la etapa</h4>' + cierre + '</div></div></section>'; }).join('')
      + '<div class="mn-sec"><h3 class="mn-h">Registros generales</h3><div class="mn-reg">'
      + [['cob', 'Nuevo cliente', 'Si lo creas tú, queda pendiente hasta el V°B° de la jefatura.'], ['con', 'Seguimiento', 'Cada llamada, mensaje o visita se anota con fecha y próxima acción.'], ['fin', 'Historial', 'Cada cambio queda guardado con tu nombre, la fecha y la hora.'], ['for', 'Pasos a mano', 'Solo la jefatura puede marcar un paso por excepción, y queda registrado.']].map(([k, t, d]) => '<div style="--c:' + MAN_COL[k] + '"><b>' + t + '</b><p>' + d + '</p></div>').join('')
      + '</div></div></div>';
  }
  function vAyuda() {
    const step = (n, t, d) => `<div class="how"><span class="hn">${n}</span><div><b>${t}</b><p class="muted">${d}</p></div></div>`;
    return `${pageHead('Ayuda', 'Cómo funciona el CRM en 2 minutos.', `<button class="btn" data-act="welcome">Ver la bienvenida</button> <button class="btn" data-act="manual-print">Imprimir manual</button>`)}
    <h2 class="sec" style="margin-top:0">Novedades: cómo se usan</h2>
    <div class="grid two nov">
      <div class="card"><div class="card-b">${step('', 'Saber qué me falta', 'Abre al cliente. Al inicio de tu etapa verás <b>"Para llegar al 100% te falta"</b>. Toca el botón de cada paso y te lleva directo al dato. Cuando todo está listo dice <b>al 100%</b>.')}
        ${step('', 'Guardar', 'Cada dato se guarda solo al salir del campo. Igual tienes el botón <b>Guardar</b> al final de cada etapa: te confirma y te dice cuánto te falta.')}
        ${step('', 'Quién lleva el cliente', 'Si el cliente no tiene responsable y tú completas un dato de tu etapa, <b>quedas como responsable</b> automáticamente. Te sale un aviso.')}</div></div>
      <div class="card"><div class="card-b">${step('', 'Recorrido de la cláusula', 'En Contratos pon la <b>fecha de cada paso cuando ocurra</b>: enviada a comercial → firmada por el cliente → enviada al banco → desembolso → file en notaría. El CRM calcula solo los días.')}
        ${step('', 'Fechas que cambian', 'Dentro de la cláusula escribe en <b>Observaciones</b> lo que falta confirmar. Cuando esté confirmado, marca <b>"Fechas confirmadas"</b>.')}
        ${step('', 'Si se va el internet', 'Sigue trabajando: arriba sale el aviso <b>"Sin conexión"</b> y todo se sube solo cuando vuelve. Solo leer PDF de Evolta y capturas necesita internet.')}</div></div>
    </div>
    <div class="card" style="margin-top:12px"><div class="card-b">${step('', 'Botón de Evolta hacia el CRM', 'Estando en la ficha de un cliente en Evolta, un toque y se abre su ficha en este CRM. <b>Se instala una sola vez:</b> 1) muestra la barra de favoritos del navegador (Ctrl + Shift + B); 2) arrastra el botón de abajo hasta esa barra; 3) abre la ficha de un cliente en Evolta y toca el botón. Si el cliente aún no está en el CRM, te lo dice. También puedes <b>pegar el enlace de Evolta en el buscador de Clientes</b>.')}
      <p style="margin:6px 0 0"><a class="btn pri" href="${esc(BOTON_EVOLTA())}" draggable="true" data-act="evbtn-info" title="Arrástralo a la barra de favoritos">CRM Cobranzas</a> <span class="small muted">← arrastra este botón a tu barra de favoritos</span></p></div></div>
    ${isJefe() ? `<div class="card" style="margin-top:12px"><div class="card-b">${step('', 'Respaldo (solo jefatura)', 'Los días <b>1 y 16</b> te aparece en Inicio el aviso del respaldo: toca <b>Descargar respaldo</b> y guarda los 2 archivos. Si algún día se pierde información: <b>Configurar → Restaurar desde respaldo</b>. Para la copia automática en Google Drive sigue la guía <b>respaldo-drive/LEEME.md</b> (te acompaña Claude).')}</div></div>` : ''}
    <p class="small muted">¿Dudas o algo no funciona? Escríbelo en <b>Buzón</b> (menú Más): llega a la jefatura.</p>
    <h2 class="sec">Manual paso a paso</h2>
    ${manualHtml()}
    <h2 class="sec">El camino de cada cliente</h2>
    <div class="flow help-flow">${STAGES.map((s, i) => `<div class="fstage" style="--sc:${colVar(s.key)}"><div class="fs-top"><span class="fs-n">${s.n}</span><b>${s.name}</b></div><p class="small muted" style="margin:6px 0">${esc(s.desc)}</p><div class="fs-who">${IC.nouser.replace('<svg', '<svg class="mini"')}${esc(s.rol)}</div></div>${i < 4 ? '<span class="arrow">›</span>' : ''}`).join('')}</div>
    <h2 class="sec">¿Qué significan los colores?</h2>
    <div class="grid two"><div class="card"><div class="card-b">${['Inmediato', 'Por acumulación', 'Bajo control', 'Cerrado'].map(a => `<div class="lg2">${alertChip(a)}<span>${ALERT_HELP[a]}</span></div>`).join('')}</div></div>
    <div class="card"><div class="card-b"><div class="lg2"><span class="badge verde">En plazo</span><span>Está dentro del tiempo permitido (SLA).</span></div><div class="lg2"><span class="badge amar">Por vencer</span><span>Faltan ${S.params.anticipo} días o menos para el límite.</span></div><div class="lg2"><span class="badge rojo">Vencido</span><span>Ya pasó el plazo.</span></div><div class="lg2"><span class="badge rojo plain">Sin asignar</span><span>Nadie es responsable todavía. Asígnalo desde la ficha o con "Tomar".</span></div></div></div></div>
    <h2 class="sec">Lo más común, paso a paso</h2>
    <div class="grid two">
      <div class="card"><div class="card-b">${step(1, 'Registrar una llamada o gestión', 'Entra a <b>Clientes</b>, abre al cliente y completa "Seguimiento del cliente": qué pasó, próxima acción y fecha compromiso.')}${step(2, 'Avanzar una etapa', 'En la ficha abre la etapa y completa las fechas (por ejemplo, firma del cliente). Cada paso se marca solo y el CRM mueve el expediente cuando la etapa se completa.')}${step(3, 'Asignar un responsable', 'En la ficha elige el nombre en "Responsable", o entra al usuario y toca <b>Tomar</b> en los expedientes sin asignar.')}</div></div>
      <div class="card"><div class="card-b">${step(4, 'Ver qué hace cada persona', 'Ve a <b>Actividad</b>: muestra cada cambio y seguimiento con el nombre de quien lo hizo.')}${step(5, 'Agregar o quitar usuarios', 'Ve a <b>Equipo</b>, abajo en "Gestionar equipo".')}${step(6, 'Descargar indicadores', 'Toca <b>Descargar Excel</b> arriba: trae productividad, eficiencia y eficacia por persona y por etapa.')}</div></div>
    </div>
    <h2 class="sec">Glosario</h2>
    <div class="card"><div class="card-b gloss">
      ${[['Kardex', 'Número de registro del documento en la notaría.'], ['Minuta', 'Borrador del contrato de compraventa que firman las partes.'], ['Carta fianza', 'Garantía del banco que respalda el desembolso.'], ['Levantamiento de hipoteca', 'Trámite para liberar la hipoteca previa del inmueble.'], ['SUNARP', 'Registro público donde se inscribe la propiedad.'], ['Independización', 'Inscripción de la unidad como inmueble propio.'], ['SLA / plazo objetivo', 'Días máximos para completar una etapa.'], ['Cuello de botella', 'Quién o qué está frenando un expediente.'], ['Eficacia', 'De lo asignado, cuánto se llegó a cerrar.'], ['Eficiencia', 'Si se atiende en menos o más días que el plazo objetivo.'], ['Productividad', 'Procesos cerrados por día hábil.']].map(([t, d]) => `<div><b>${t}</b><span class="muted">${d}</span></div>`).join('')}</div></div>`;
  }
  function showWelcome() {
    const s = (n, t, d) => `<div class="how"><span class="hn">${n}</span><div><b>${t}</b><p class="muted">${d}</p></div></div>`;
    modal({ title: 'Bienvenida al CRM de Contratos y Cobranzas', ok: 'Entendido, empezar', cancel: '', body: `<p class="muted" style="margin-top:0">Cada cliente pasa por <b>5 etapas</b>: Cobranzas → Contratos → Finanzas → Formalización → Postventa.</p>
      ${s(1, 'Elige quién eres', 'Arriba, en "Trabajando como". Así queda registrado quién hizo cada acción.')}${s(2, 'Abre Mi día', 'Ahí ves tus expedientes del más urgente al menos urgente, con un botón para el siguiente paso.')}${s(3, 'Completa tus datos', 'En cada cliente llena las fechas y estados de tu etapa: los pasos se marcan solos. Usa para anotar una gestión en 2 toques.')}${s(4, 'Mide resultados', 'Con "Descargar Excel" obtienes productividad, eficiencia y eficacia.')}
      <p class="small muted">Tip: el botón <b>/ </b> cambia entre modo noche y día. Puedes volver a esta guía en <b>Ayuda</b>.</p>`, onOk: () => { try { localStorage.setItem('crm-mg-welcome', '1'); } catch (e) { } }, onCancel: () => { try { localStorage.setItem('crm-mg-welcome', '1'); } catch (e) { } } });
  }

  /* ---- Devoluciones de venta (Seguimiento): datos del cliente (del CRM, del PDF de Evolta o a mano), cuenta de destino,
     captura del correo de solicitud y formato PDF. Cada mes se descarga un respaldo en ZIP para guardarlo fuera de la nube. */
  let DV = [], dvUnsub = null, dvErr = '', dvListo = false, dvReintento = null;
  const DV_K = 'crm-mg-dev', DV_RESP_K = 'crm-mg-dev-respaldo';
  const DV_EST = { Pendiente: 'amar', Programada: 'verde', Devuelta: 'verde', Anulada: 'gris' }, DV_ORD = { Pendiente: 0, Programada: 1, Devuelta: 2, Anulada: 3 };
  // Pendiente → espera la autorización de Víctor Guevara o de la Gerencia General; Programada → programada y derivada a Contabilidad: con eso se cierra
  const DV_LBL = { Pendiente: 'Pendiente de autorización', Programada: 'Programada y derivada a Contabilidad', Devuelta: 'Devuelta (con constancia)', Anulada: 'Anulada' };
  const DV_AUTORIZAN = ['Víctor Guevara', 'Gerente General'];
  const dvGestor = (x) => x.gestor || (x.creado || {}).por || '';
  const dvRegTs = (x) => (x.creado || {}).ts || x.ts || null; // cuándo se digitó en el CRM
  const dvRegFecha = (x) => { const t = dvRegTs(x); return t ? iso(new Date(t)) : ''; };
  const dvFin = (x) => x.estado === 'Programada' || x.estado === 'Devuelta' ? (x.fDerivada || x.fProgramada || x.fDevolucion || '') : '';
  function dvTiempo(x) {
    if (x.estado === 'Anulada' || !x.fSolicitud) return null;
    const a = pd(x.fSolicitud), f = dvFin(x), b = f ? pd(f) : today(), meta = +S.params.metaDev || 5;
    const dias = diasEntre(a, b < a ? a : b), enCurso = !f, reg = dvRegFecha(x) ? diasEntre(a, pd(dvRegFecha(x)) < a ? a : pd(dvRegFecha(x))) : null;
    return { dias, enCurso, meta, reg, sem: dias > meta ? 'rojo' : enCurso && dias >= meta * 0.8 ? 'amarillo' : 'verde' };
  }
  const dvProd = (L) => prodDe(L.map(dvTiempo).filter(Boolean).map(t => ({ cerrado: !t.enCurso, dias: t.dias, meta: t.meta, vencido: t.sem === 'rojo' })));
  function dvTiemposHtml() {
    const L = DV.filter(x => dvTiempo(x)), U = unidadDias(), meta = +S.params.metaDev || 5, mP = metaProd();
    if (!L.length) return '';
    const T = L.map(x => ({ x, t: dvTiempo(x) })), cer = T.filter(r => !r.t.enCurso), ab = T.filter(r => r.t.enCurso), venc = ab.filter(r => r.t.sem === 'rojo');
    const P = dvProd(L), med = mediana(cer.map(r => r.t.dias)), regs = T.map(r => r.t.reg).filter(v => v != null), medReg = mediana(regs);
    const ges = [...new Set(L.map(dvGestor).filter(Boolean))].map(g => { const G = L.filter(x => dvGestor(x) === g), TT = G.map(dvTiempo); return { g, n: G.length, ab: TT.filter(t => t.enCurso).length, venc: TT.filter(t => t.enCurso && t.sem === 'rojo').length, med: mediana(TT.filter(t => !t.enCurso).map(t => t.dias)), p: dvProd(G) }; }).sort((a, b) => (b.p.productividad ?? -1) - (a.p.productividad ?? -1));
    const k = (n, l, c) => `<div class="kpi"><div class="n ${c || ''}">${n}</div><div class="small muted">${l}</div></div>`;
    return `<details class="card tp-card prod-exp" open><summary class="card-h"><h2>Tiempo de atención de las solicitudes</h2><span class="small muted">De la solicitud del cliente a la derivación a Contabilidad · meta ${meta} ${U}</span></summary><div class="card-b">
      <div class="kpis ops-kpis">${k(med == null ? '—' : med + ' <span class="small muted">' + U + '</span>', 'Mediana de atención (cerradas)')}${k(P.productividad == null ? '—' : P.productividad + '%', `Productividad · eficacia ${P.eficacia ?? '—'}% × eficiencia ${P.eficiencia ?? '—'}%`, P.productividad == null ? '' : 'txt-' + prodColor(P.productividad, mP))}${k(venc.length, `Pendientes que ya pasaron ${meta} ${U}`, venc.length ? 'txt-rojo' : '')}${k(medReg == null ? '—' : medReg + ' <span class="small muted">' + U + '</span>', 'Mediana de la solicitud al registro en el CRM')}</div>
      ${ges.length ? `<div class="ops-tw">${tbl('dv-ges-t', [{ h: 'Gestiona', s: r => r.g, f: r => `<span class="dv-ges"><span class="avatar sm">${initials(r.g)}</span>${esc(r.g)}</span>` }, { h: 'Devoluciones', cls: 'r', s: r => r.n, f: r => r.n },
        { h: 'Mediana (días)', cls: 'r', s: r => r.med ?? -1, f: r => r.med == null ? '<span class="muted">—</span>' : `<b>${r.med}</b>` }, { h: 'Eficacia', cls: 'r', s: r => r.p.eficacia ?? -1, f: r => prodBadge(r.p.eficacia, +S.params.metaEficacia) }, { h: 'Eficiencia', cls: 'r', s: r => r.p.eficiencia ?? -1, f: r => prodBadge(r.p.eficiencia, +S.params.metaEficiencia) },
        { h: '<b>Productividad</b>', cls: 'r', s: r => r.p.productividad ?? -1, f: r => prodBadge(r.p.productividad, mP) }, { h: 'Pendientes', cls: 'r', s: r => r.ab, f: r => r.ab ? `${r.ab}${r.venc ? ` <span class="badge rojo">${r.venc} vencida${r.venc > 1 ? 's' : ''}</span>` : ''}` : '<span class="muted">0</span>' }], ges, '')}</div>` : ''}
      ${can('a_params') ? `<p class="small muted" style="margin:10px 0 0">Meta de atención: <input type="number" min="1" value="${meta}" data-pk="metaDev" style="width:64px"> ${U}, desde la solicitud hasta programarla y derivarla a Contabilidad.</p>` : ''}</div></details>`;
  }
  const dvEstHtml = (x) => { const l = DV_LBL[x.estado] || x.estado || '';
    const sub = x.estado === 'Pendiente' ? `Autoriza: ${esc(x.autorizadaPor || DV_AUTORIZAN.join(' o '))}` : x.estado === 'Programada' ? `${x.fDerivada ? 'Derivada el ' + fdate(x.fDerivada) + ' · ' : ''}Cerrada` : '';
    return `<span class="badge ${DV_EST[x.estado] || ''}">${x.estado === 'Programada' ? '✔ ' : x.estado === 'Pendiente' ? '' : ''}${esc(l)}</span>${sub ? `<div class="small muted">${sub}</div>` : ''}`; };
  const DV_MOTIVOS = ['Desistimiento de separación', 'Desistimiento de compra', 'Pago en exceso', 'Resolución de contrato', 'Otro'];
  const DV_CUENTAS = ['de ahorros soles', 'de ahorros dólares', 'corriente soles', 'corriente dólares'];
  const DV_G = [
    ['Datos del cliente', [['proyecto', 'Proyecto / Edificio', 'list'], ['distrito', 'Distrito'], ['unidad', 'Departamento Nº'], ['cliente', 'Cliente (titular)', '', 2], ['dni', 'DNI'], ['conyuge', 'Cónyuge'], ['dniConyuge', 'DNI del cónyuge'], ['domicilio', 'Domicilio fiscal', '', 2], ['telefono', 'Teléfono / celular'], ['email', 'Correo electrónico'], ['centroLaboral', 'Centro laboral'], ['precioDpto', 'Precio del departamento (S/)', 'n'], ['precioTotal', 'Precio total (S/)', 'n']]],
    ['Devolución', [['empresa', 'Empresa', 'list'], ['importe', 'Importe a devolver (S/)', 'n'], ['penalidad', 'Penalidad aplicada al cliente (S/)', 'n'], ['motivoPenalidad', 'Motivo de la penalidad', '', 2], ['motivo', 'Motivo', DV_MOTIVOS], ['fSolicitud', 'Fecha de la solicitud', 'd'], ['gestor', 'Gestiona la devolución', 'gestor'], ['solicitadoPor', 'Solicitado por'], ['fLiberacion', 'Unidad liberada en el sistema', 'd'], ['fProgramada', 'Fecha programada de devolución', 'd'], ['autorizadaPor', 'Autoriza (Víctor Guevara o Gerente General)', 'list'], ['estado', 'Estado', 'estado'], ['fDerivada', 'Derivada a Contabilidad el', 'd'], ['fDevolucion', 'Fecha en que se devolvió', 'd'], ['obs', 'Observaciones', 'ta', 2]]],
    ['Cuenta de destino', [['banco', 'Banco', 'list'], ['tipoCuenta', 'Tipo de cuenta', DV_CUENTAS], ['cuenta', 'N° de cuenta'], ['cci', 'CCI (20 dígitos)'], ['titularCuenta', 'Titular de la cuenta', '', 2]]]
  ];
  const hay = (v) => v !== undefined && v !== null && String(v).trim() !== '';
  const dvMes = (d) => String(d.fSolicitud || iso(new Date(d.ts || Date.now()))).slice(0, 7);
  const mesLargo = (m) => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm - 1, 1).toLocaleDateString('es-PE', { month: 'long', year: 'numeric' }); };
  function dvLocal(save) { try { if (save) localStorage.setItem(DV_K, JSON.stringify(DV)); else DV = JSON.parse(localStorage.getItem(DV_K) || '[]'); } catch (e) { if (save) toast('No hay espacio en este navegador para guardar las capturas'); } }
  function stopDev() { clearTimeout(dvReintento); if (dvUnsub) { dvUnsub(); dvUnsub = null; } DV = []; dvErr = ''; dvListo = false; }
  function startDev() {
    stopDev(); if (!can('v_dev')) return; // sin permiso no se descargan datos bancarios a ese navegador
    dvUnsub = CL.listenCol('devoluciones', (ch) => { ch.forEach(c => { const i = DV.findIndex(x => x.id === c.id); if (c.type === 'removed') { if (i >= 0) DV.splice(i, 1); } else if (i >= 0) DV[i] = c.data; else DV.push(c.data); }); dvErr = ''; dvListo = true; scheduleRender(); },
      (e) => { dvUnsub = null; dvReintento = setTimeout(() => { if (cloudState === 'ready') startDev(); }, 20000); dvErr = e && e.code === 'permission-denied' ? 'Las devoluciones aún no están activadas en Firebase (falta actualizar las reglas).' : 'No se pudieron cargar las devoluciones.'; scheduleRender(); });
  }
  async function dvGuardar(d) { if (CL.enabled) { await CL.setDoc('devoluciones', d.id, d); const i = DV.findIndex(x => x.id === d.id); if (i >= 0) DV[i] = d; else DV.push(d); if (!dvUnsub) startDev(); } else { const i = DV.findIndex(x => x.id === d.id); if (i >= 0) DV[i] = d; else DV.push(d); dvLocal(true); } }
  // sin internet, dos personas podrían sacar el mismo número: se agrega una marca de 2 letras al final
  const sufOff = () => navigator.onLine ? '' : '-' + Array.from({ length: 2 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  const dvCodigo = () => { const y = new Date().getFullYear(), re = new RegExp('^DEV-' + y + '-(\\d+)(?:-[A-Z]{2})?$'); const n = Math.max(0, ...DV.map(x => Number((re.exec(x.codigo || '') || [])[1] || 0))); return `DEV-${y}-${String(n + 1).padStart(4, '0')}${sufOff()}`; };
  function dvDraft(id) {
    if (ui.dvId === id && ui.dv) return ui.dv;
    const ex = DV.find(x => x.id === id);
    ui.dvId = id; ui.dv = ex ? JSON.parse(JSON.stringify(ex)) : { id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), estado: 'Pendiente', tipoCuenta: 'de ahorros soles', gestor: S.actor || '', nuevo: true };
    return ui.dv;
  }
  function dvDeOp(o) {
    const d = ui.dv, set = (k, v) => { if (hay(v)) d[k] = v; };
    if (o.id) d.opId = o.id;
    set('cliente', o.cliente); set('dni', o.dni); set('proyecto', o.proyecto); set('unidad', String(o.unidad || '').replace(/^(dpto\.?|departamento)\s*/i, ''));
    set('email', o.email); set('telefono', o.telefono); set('empresa', o.id ? empresaDe(o) : o.empresa); set('precioDpto', o.precio); set('precioTotal', o.precio);
  }
  async function dvPdfEvolta(file) {
    toast('Leyendo el estado de cuenta…');
    try { const { fields } = await EVOLTA.fromPdf(await file.arrayBuffer()); const o = S.ops.find(x => fields.dni && String(x.dni || '').trim() === fields.dni);
      dvDeOp(o ? { ...o, ...fields } : fields); toast(o ? `Datos de ${o.cliente} cargados (cliente del CRM)` : 'Datos del cliente cargados del PDF'); } catch (e) { toast('No se pudo leer el PDF: ' + e.message); }
    render(true);
  }
  async function dvImagen(file, k) { try { ui.dv[k] = await bzImagen(file, 450000); toast(k === 'solicitud' ? 'Captura del correo adjunta' : 'Constancia adjunta'); } catch (e) { toast(e.message); } render(true); }
  async function dvLeerCaptura() {
    const d = ui.dv; if (!d || !d.solicitud) return toast('Primero adjunta la captura del correo');
    toast('Leyendo la captura… (la primera vez tarda un poco)');
    try {
      const r = DEVOLUCION.leerCorreo(await EVOLTA.ocr(await (await fetch(d.solicitud)).blob()));
      if (!d.opId && r.dni) { const o = S.ops.find(x => String(x.dni || '').trim() === r.dni); if (o) dvDeOp(o); }
      const puestos = Object.keys(r).filter(k => !hay(d[k])); puestos.forEach(k => d[k] = r[k]);
      toast(puestos.length ? `Se llenaron ${puestos.length} datos de la captura. Revísalos antes de guardar.` : 'No se encontraron datos nuevos en la captura');
    } catch (e) { toast('No se pudo leer la captura: ' + e.message); }
    render(true);
  }
  async function dvGuardarForm() {
    const d = ui.dv; if (!d) return;
    const falta = [['cliente', 'el cliente'], ['dni', 'el DNI'], ['importe', 'el importe'], ['titularCuenta', 'el titular de la cuenta']].filter(([k]) => !hay(d[k])).map(x => x[1]);
    if (!hay(d.cuenta) && !hay(d.cci)) falta.push('la cuenta o el CCI');
    if (falta.length) return toast('Falta completar: ' + falta.join(', '));
    if (hay(d.cci) && String(d.cci).replace(/\D/g, '').length !== 20 && !await ask('El CCI no tiene 20 dígitos. ¿Guardar igual?', 'Guardar igual')) return;
    const dup = DV.find(x => x.id !== d.id && x.estado !== 'Anulada' && ((hay(d.dni) && String(x.dni || '').trim() === String(d.dni).trim() && String(x.unidad || '').trim().toUpperCase() === String(d.unidad || '').trim().toUpperCase()) || (hay(d.cci) && String(x.cci || '').replace(/\D/g, '') === String(d.cci).replace(/\D/g, '') && Number(x.importe) === Number(String(d.importe).replace(/[^\d.]/g, '')))));
    if (dup && d.nuevo && !await ask(`Ya existe la devolución ${dup.codigo || ''} de ${dup.cliente || ''} (${dup.proyecto || ''} ${dup.unidad || ''}, ${DEVOLUCION.soles(dup.importe)}, ${DV_LBL[dup.estado] || dup.estado}). ¿Registrar otra de todas formas?`, 'Registrar otra')) return;
    if (!d.solicitud && !await ask('No adjuntaste la captura del correo de solicitud, que es el sustento de la devolución. ¿Guardar sin ella?', 'Guardar sin captura')) return;
    ['importe', 'precioDpto', 'precioTotal', 'penalidad'].forEach(k => { if (hay(d[k])) d[k] = Number(String(d[k]).replace(/[^\d.]/g, '')) || 0; });
    if (!hay(d.gestor)) d.gestor = dvGestor(d) || S.actor || '';
    if (Number(d.penalidad) > 0 && !hay(d.motivoPenalidad)) return toast('Escribe el motivo de la penalidad aplicada al cliente');
    if (d.estado === 'Programada') { const f2 = [['autorizadaPor', 'quién autorizó (Víctor Guevara o Gerente General)'], ['fProgramada', 'la fecha programada de devolución']].filter(([k]) => !hay(d[k])).map(x => x[1]); if (f2.length) return toast('Para programarla y derivarla a Contabilidad falta: ' + f2.join(', ')); if (!d.fDerivada) d.fDerivada = iso(today()); }
    if (d.estado === 'Devuelta' && !d.fDevolucion) d.fDevolucion = iso(today());
    if (!d.fSolicitud) d.fSolicitud = iso(today());
    const nuevo = !!d.nuevo, out = JSON.parse(JSON.stringify(d)); delete out.nuevo;
    if (!out.codigo) out.codigo = dvCodigo();
    out.mod = { por: S.actor, ts: Date.now() }; if (nuevo) out.creado = { por: S.actor, ts: Date.now() }; out.ts = out.ts || Date.now();
    try { await dvGuardar(out); } catch (e) { return toast('No se pudo guardar: ' + (e.code === 'permission-denied' ? 'las devoluciones aún no están activadas en Firebase' : e.message)); }
    S.log.push({ ts: Date.now(), usuario: S.actor, opId: out.opId || '—', etapa: 'gen', campo: 'devolucion', antes: '', despues: `${out.codigo} · ${DV_LBL[out.estado] || out.estado} · ${DEVOLUCION.soles(out.importe)}${Number(out.penalidad) > 0 ? ' · penalidad ' + DEVOLUCION.soles(out.penalidad) : ''}` }); save();
    toast(`✓ ${out.codigo} guardada`); ui.dv = null; ui.dvId = null;
    if (location.hash === '#/devolucion/' + out.id) render(true); else location.hash = '#/devolucion/' + out.id;
  }
  function dvExcel(list, bajar) {
    const C = [['Código', 'codigo'], ['Fecha solicitud', 'fSolicitud', 'd'], ['Estado', x => DV_LBL[x.estado] || x.estado || ''], ['Gestiona', x => dvGestor(x)], ['Derivada a Contabilidad', 'fDerivada', 'd'], ['Cliente', 'cliente'], ['DNI', 'dni'], ['Proyecto', 'proyecto'], ['Departamento', 'unidad'], ['Distrito', 'distrito'], ['Empresa', 'empresa'], ['Importe a devolver', 'importe', 'n'], ['Penalidad al cliente', 'penalidad', 'n'], ['Motivo de la penalidad', 'motivoPenalidad'], ['Motivo', 'motivo'], ['Solicitado por', 'solicitadoPor'], ['Unidad liberada', 'fLiberacion', 'd'], ['Fecha programada', 'fProgramada', 'd'], ['Fecha de devolución', 'fDevolucion', 'd'], ['Autorizada por', 'autorizadaPor'],
      ['Banco', 'banco'], ['Tipo de cuenta', 'tipoCuenta'], ['N° de cuenta', 'cuenta'], ['CCI', 'cci'], ['Titular de la cuenta', 'titularCuenta'], ['Teléfono', 'telefono'], ['Correo', 'email'], ['Cónyuge', 'conyuge'], ['DNI cónyuge', 'dniConyuge'], ['Domicilio fiscal', 'domicilio'], ['Centro laboral', 'centroLaboral'], ['Precio departamento', 'precioDpto', 'n'], ['Precio total', 'precioTotal', 'n'], ['Observaciones', 'obs'],
      ['Captura de solicitud', x => x.solicitud ? 'Sí' : 'No'], ['Registrado por', x => (x.creado || {}).por || ''], ['Registrada en el CRM', x => dvRegFecha(x), 'd'], ['Días de atención (hábiles)', x => { const t = dvTiempo(x); return t ? t.dias : ''; }], ['Meta (días)', x => dvTiempo(x) ? +S.params.metaDev || 5 : ''], ['Cumple la meta', x => { const t = dvTiempo(x); return !t ? '' : t.enCurso ? (t.sem === 'rojo' ? 'Vencida (en curso)' : 'En curso') : (t.sem === 'rojo' ? 'No' : 'Sí'); }], ['Días de la solicitud al registro', x => { const t = dvTiempo(x); return t && t.reg != null ? t.reg : ''; }]];
    const data = list.map(x => { const r = {}; C.forEach(([h, k, t]) => { const v = typeof k === 'function' ? k(x) : x[k]; r[h] = !hay(v) ? '' : t === 'n' ? Number(v) : t === 'd' ? xlDate(v) : String(v); }); return r; });
    const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ 'Sin datos': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' });
    if (data.length) { ws['!cols'] = Object.keys(data[0]).map(k => ({ wch: /Cliente|Titular|Empresa|Domicilio|Observ/.test(k) ? 32 : Math.max(12, k.length + 2) })); ws['!autofilter'] = { ref: ws['!ref'] }; }
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Devoluciones');
    if (bajar) { XLSX.writeFile(wb, `Devoluciones_${iso(today())}.xlsx`, { cellDates: true }); toast(`Excel con ${list.length} devoluciones`); }
    return wb;
  }
  function dvZipModal(mes) {
    const meses = [...new Set(DV.map(dvMes))].sort().reverse(); if (!meses.length) return toast('Aún no hay devoluciones para respaldar');
    const sel = mes && meses.includes(mes) ? mes : meses[0];
    modal({ title: 'Respaldo mensual de devoluciones', ok: 'Descargar ZIP', body: `<p class="small" style="margin-top:0">Se descarga en tu computadora un ZIP con una carpeta por devolución (formato PDF, captura del correo de solicitud y constancia de transferencia) y un Excel del mes. Guárdalo en tu carpeta de respaldos: no ocupa espacio en Drive.</p>
      <div class="form"><label>Mes<select id="dv-zm">${meses.map(m => `<option value="${m}" ${m === sel ? 'selected' : ''}>${mesLargo(m)} · ${DV.filter(x => dvMes(x) === m).length} devoluciones</option>`).join('')}</select></label></div>`,
      onOk: (dlg) => { const m = dlg.querySelector('#dv-zm').value, lista = DV.filter(x => dvMes(x) === m).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)));
        toast('Preparando el respaldo…');
        const buf = XLSX.write(dvExcel(lista), { type: 'array', bookType: 'xlsx' });
        DEVOLUCION.zipMes(lista, m, buf, { por: fullName(S.actor) }).then(() => { try { if ((localStorage.getItem(DV_RESP_K) || '') < m) localStorage.setItem(DV_RESP_K, m); } catch (e) { } toast('✓ Respaldo descargado'); render(true); })
          .catch(e => toast('No se pudo crear el respaldo: ' + e.message)); } });
  }
  const dvFilter = () => ui.dvF || (ui.dvF = { q: '', est: '', mes: '', emp: '', ges: '' });
  function dvRows() {
    const F = dvFilter(), n = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), q = n(F.q);
    return DV.filter(x => (!F.est || x.estado === F.est) && (!F.mes || dvMes(x) === F.mes) && (!F.emp || x.empresa === F.emp) && (!F.ges || dvGestor(x) === F.ges) && (!q || n([x.codigo, x.cliente, x.dni, x.proyecto, x.unidad, x.titularCuenta].join(' ')).includes(q)))
      .sort((a, b) => ((DV_ORD[a.estado] ?? 9) - (DV_ORD[b.estado] ?? 9)) || String(b.fSolicitud || '').localeCompare(String(a.fSolicitud || '')));
  }
  function vDevoluciones() {
    const F = dvFilter(), id = 'rg-dv', mesAct = iso(today()).slice(0, 7), t = today(), prev = iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)).slice(0, 7);
    const build = () => {
      const L = dvRows(), sum = (A) => DEVOLUCION.soles(A.reduce((s, x) => s + (Number(x.importe) || 0), 0)) || 'S/ 0.00';
      const pend = DV.filter(x => x.estado === 'Pendiente'), prog = DV.filter(x => (x.estado === 'Programada' || x.estado === 'Devuelta') && String(x.fDerivada || x.fProgramada || x.fDevolucion || '').slice(0, 7) === mesAct), pen = DV.filter(x => Number(x.penalidad) > 0 && x.estado !== 'Anulada'), sin = DV.filter(x => !x.solicitud && x.estado !== 'Anulada');
      const sumPen = DEVOLUCION.soles(pen.reduce((t, x) => t + (Number(x.penalidad) || 0), 0)) || 'S/ 0.00';
      const kpi = (n, l, c) => `<div class="kpi card ${c || ''}"><div><div class="n">${n}</div><div class="l">${l}</div></div></div>`;
      const cols = [{ h: 'Código', s: x => x.codigo, f: x => `<a href="#/devolucion/${x.id}"><b>${esc(x.codigo || '—')}</b></a>` }, { h: 'Solicitud', s: x => x.fSolicitud, f: x => fdate(x.fSolicitud) || '—' },
        { h: 'Registrada en el CRM', s: x => dvRegTs(x) || 0, f: x => dvRegTs(x) ? `${fdate(dvRegFecha(x))}<div class="small muted">${new Date(dvRegTs(x)).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}${(x.creado || {}).por ? ' · ' + esc(x.creado.por) : ''}</div>` : '—' },
        { h: 'Cliente', s: x => x.cliente, f: x => `<a href="#/devolucion/${x.id}">${esc(x.cliente || '')}</a><div class="small muted">DNI ${esc(x.dni || '—')}</div>` }, { h: 'Proyecto · Dpto', s: x => x.proyecto, f: x => `${esc(x.proyecto || '')}${x.unidad ? ' · ' + esc(x.unidad) : ''}` },
        { h: 'Empresa', s: x => x.empresa, f: x => esc(x.empresa || '—') }, { h: 'Importe', cls: 'r', s: x => Number(x.importe) || 0, f: x => (DEVOLUCION.soles(x.importe) || '—') + (Number(x.penalidad) > 0 ? `<div class="small txt-rojo" title="${esc(x.motivoPenalidad || '')}">Penalidad ${DEVOLUCION.soles(x.penalidad)}</div>` : '') }, { h: 'Programada', s: x => x.fProgramada, f: x => fdate(x.fProgramada) || '—' },
        { h: 'Gestiona', s: x => dvGestor(x), f: x => dvGestor(x) ? `<span class="dv-ges"><span class="avatar sm">${initials(dvGestor(x))}</span>${esc(dvGestor(x))}</span>` : '<span class="badge amar plain">Sin asignar</span>' },
        { h: 'Tiempo', cls: 'r', s: x => { const t = dvTiempo(x); return t ? t.dias : -1; }, f: x => { const t = dvTiempo(x); if (!t) return '<span class="muted">—</span>'; return `<span class="nowrap">${semDot(t.sem)} <b>${t.dias}</b> / ${t.meta} d</span><div class="small muted">${t.enCurso ? 'en curso' : 'atendida'}</div>`; } },
        { h: 'Estado', s: x => DV_ORD[x.estado], f: x => dvEstHtml(x) }, { h: 'Sustento', f: x => x.solicitud ? '<span title="Captura del correo adjunta">Correo</span>' : '<span class="badge rojo plain">Sin captura</span>' },
        { h: '', cls: 'nowrap', f: x => `<button class="btn sm" data-act="dv-pdf" data-id="${x.id}">Formato</button>` }];
      return `<div class="kpis ops-kpis">${kpi(pend.length, `Pendientes de autorización · ${sum(pend)}`, pend.length ? 'warn' : '')}${kpi(prog.length, `Programadas y derivadas a Contabilidad este mes · ${sum(prog)}`)}${kpi(pen.length, `Con penalidad al cliente · ${sumPen}`)}${kpi(sin.length, 'Sin captura del correo', sin.length ? 'bad' : '')}</div>
        ${dvTiemposHtml()}<div class="ops-tw full">${tbl(id + '-t', cols, L, DV.length ? 'No hay devoluciones con estos filtros.' : 'Aún no hay devoluciones. Toca “Nueva devolución” para registrar la primera.')}</div>`;
    };
    let hecho = ''; try { hecho = localStorage.getItem(DV_RESP_K) || ''; } catch (e) { }
    const aviso = isJefe() && t.getDate() <= 15 && hecho < prev && DV.some(x => dvMes(x) === prev)
      ? `<div class="dv-aviso"><span>Inicio de mes: descarga el <b>respaldo de devoluciones de ${mesLargo(prev)}</b> y guárdalo en tu computadora.</span><button class="btn sm pri" data-act="dv-zip" data-mes="${prev}">Descargar respaldo</button></div>` : '';
    const sel = (k, label, opts) => `<select data-dvf="${k}"><option value="">${label}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${F[k] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `${pageHead('Devoluciones', 'Devoluciones de venta: datos del cliente, cuenta de destino, sustento y formato.', `<a class="btn pri" href="#/devolucion/nueva">➕ Nueva devolución</a> <button class="btn" data-act="dv-excel">Excel</button> <button class="btn" data-act="dv-zip">Respaldo del mes</button>`)}
      ${dvErr ? `<div class="ev-falta" style="margin-bottom:12px">${esc(dvErr)}</div>` : ''}${aviso}
      <div class="filters"><input type="search" placeholder="Buscar código, cliente, DNI, dpto…" value="${esc(F.q)}" data-dvf="q" autocomplete="off">
        ${sel('est', 'Todos los estados', Object.keys(DV_EST).map(e => [e, DV_LBL[e]]))}${sel('mes', 'Todos los meses', [...new Set(DV.map(dvMes))].sort().reverse().map(m => [m, mesLargo(m)]))}${sel('emp', 'Todas las empresas', [...new Set(DV.map(x => x.empresa).filter(Boolean))].sort().map(e => [e, e]))}${sel('ges', 'Todos los responsables', [...new Set(DV.map(dvGestor).filter(Boolean))].sort().map(e => [e, e]))}</div>
      ${region(id, build)}`;
  }
  function vDevolucion(id) {
    if (id !== 'nueva' && !DV.find(x => x.id === id) && !(ui.dvId === id && ui.dv)) return `${pageHead('Devolución', '', '<a class="btn" href="#/devoluciones">‹ Volver</a>')}<div class="empty">${dvErr ? esc(dvErr) : dvListo || !CL.enabled ? 'No se encontró esta devolución.' : 'Cargando…'}</div>`;
    const d = dvDraft(id), uq = (A) => [...new Set(A.filter(Boolean))].sort();
    const listas = { proyecto: uq(S.ops.map(o => o.proyecto)), empresa: uq([...S.ops.map(empresaDe), ...DV.map(x => x.empresa)]), autorizadaPor: uq([...DV_AUTORIZAN, ...DV.map(x => x.autorizadaPor)]),
      banco: uq(['BCP', 'BBVA', 'Interbank', 'Scotiabank', 'BanBif', 'Pichincha', 'Banco de la Nación', ...DV.map(x => x.banco)]) };
    const campo = ([k, l, t, w]) => { const v = d[k] ?? '', base = `data-dv="${k}" id="dv-${k}" autocomplete="off"`;
      const inp = t === 'gestor' ? `<select ${base}><option value="">Elige quién la gestiona</option>${[...new Set([...S.users.map(u => u.name), ...(v ? [v] : [])])].map(o => `<option ${v === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
        : t === 'estado' ? `<select ${base}>${Object.keys(DV_EST).map(o => `<option value="${o}" ${v === o ? 'selected' : ''}>${esc(DV_LBL[o])}</option>`).join('')}</select>`
        : Array.isArray(t) ? `<select ${base}><option value=""></option>${t.map(o => `<option ${v === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
        : t === 'ta' ? `<textarea ${base} rows="2">${esc(v)}</textarea>` : t === 'd' ? `<input type="date" ${base} value="${esc(v)}">`
        : `<input ${base} value="${esc(v)}" ${t === 'n' ? 'inputmode="decimal"' : ''} ${t === 'list' ? `list="dvl-${k}"` : ''}>`;
      return `<label class="dv-f${w === 2 ? ' w2' : ''}" for="dv-${k}"><span>${l}</span>${inp}</label>`; };
    const capt = (k, titulo, ayuda) => `<div class="dv-cap"><b>${titulo}</b><span class="small muted">${ayuda}</span>${d[k]
      ? `<button type="button" class="dv-th" data-act="dv-ver" data-k="${k}"><img src="${d[k]}" alt="${titulo}"></button><div class="dv-cb">${k === 'solicitud' ? '<button class="btn sm pri" data-act="dv-ocr">Leer datos de la captura</button>' : ''}<button class="btn sm" data-act="dv-quitar" data-k="${k}">Quitar</button></div>`
      : `<label class="dv-drop">Pega la captura con <b>Ctrl + V</b> o <u>elige un archivo</u><input type="file" accept="image/*" data-dvimg="${k}" style="display:none"></label>`}</div>`;
    const op = d.opId && getOp(d.opId);
    return `${pageHead(d.codigo || 'Nueva devolución', d.codigo ? `${esc(d.cliente || '')} · gestiona ${esc(dvGestor(d) || '—')} · registrada por ${esc(((d.creado || {}).por) || '—')}` : 'Registra la solicitud, adjunta el correo y genera el formato.',
        `<a class="btn" href="#/devoluciones">‹ Volver</a> <button class="btn" data-act="dv-pdf">Formato PDF</button>${!d.nuevo && isAdmin() ? ' <button class="btn" data-act="dv-del">Eliminar</button>' : ''} <button class="btn pri" data-act="dv-guardar">Guardar</button>`)}
      <div class="dv-form">
      <div class="card"><div class="card-b"><h3 class="dv-h">1. Carga los datos del cliente</h3>
        <div class="dv-cargas"><label class="dv-f dv-bus" for="dv-buscar"><span>Buscar en el CRM (nombre, DNI o unidad)</span><input id="dv-buscar" list="dvl-ops" placeholder="Escribe y elige de la lista" autocomplete="off"></label>
          <button class="btn" data-act="dv-evolta">Cargar PDF de Evolta</button><input type="file" id="dv-evfile" accept="application/pdf" style="display:none"><span class="small muted">o llénalos a mano más abajo.</span></div>
        ${op ? `<p class="small" style="margin:8px 0 0">Vinculada al cliente <a href="#/cliente/${op.id}"><b>${esc(op.cliente)}</b></a> (${op.id}).</p>` : ''}</div></div>
      <div class="card"><div class="card-b"><h3 class="dv-h">2. Sustento</h3><div class="dv-caps">${capt('solicitud', 'Correo de solicitud', 'Captura del correo que pide la devolución. Con “Leer datos” se llenan la cuenta, el CCI, el titular y el importe.')}${capt('voucher', 'Constancia de transferencia', 'Opcional: cuando ya se devolvió el dinero.')}</div></div></div>
      ${DV_G.map(([tt, fs], i) => `<div class="card"><div class="card-b"><h3 class="dv-h">${i + 3}. ${tt}</h3><div class="dv-grid">${fs.map(campo).join('')}</div></div></div>`).join('')}
      <div class="dv-acc"><button class="btn" data-act="dv-pdf">Formato PDF</button><button class="btn pri" data-act="dv-guardar">Guardar devolución</button></div></div>
      <datalist id="dvl-ops">${S.ops.map(o => `<option value="${esc(o.id)} · ${esc(o.cliente || '')} · DNI ${esc(o.dni || '—')} · ${esc(o.proyecto || '')} ${esc(o.unidad || '')}"></option>`).join('')}</datalist>
      ${Object.entries(listas).map(([k, L]) => `<datalist id="dvl-${k}">${L.map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>`).join('')}`;
  }
  document.addEventListener('input', (e) => {
    const t = e.target, c = ui.cg;
    if (c && t.dataset) { if (t.dataset.cg) c[t.dataset.cg] = t.value; if (t.dataset.cgi && c.items[t.dataset.cgi]) c.items[t.dataset.cgi][t.dataset.k] = t.value; if (t.dataset.cgd && c.docs[t.dataset.cgd]) c.docs[t.dataset.cgd][t.dataset.k] = t.value; if (t.dataset.cgr) c.rec[t.dataset.cgr] = t.value; }
    if (t.dataset && t.dataset.dv && ui.dv) ui.dv[t.dataset.dv] = t.value;
    if (t.dataset && t.dataset.dvf) { dvFilter()[t.dataset.dvf] = t.value; refresh('rg-dv'); }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'cg-buscar') { const o = getOp(String(t.value).split(' · ')[0].trim()); if (o) { if (cgAgregarOp(o)) toast(o.cliente + ' agregado al cargo'); render(true); setTimeout(() => { const i = $('#cg-buscar'); if (i) i.focus(); }, 30); } }
    if (t.dataset && t.dataset.cgr === 'rel' && ui.cg) ui.cg.rec.rel = t.value;
    if (t.dataset && t.dataset.cgdni && t.files[0] && ui.cgVal) { const v = ui.cgVal, k = t.dataset.cgdni; if (v[k + 'Url']) URL.revokeObjectURL(v[k + 'Url']); v[k] = t.files[0]; v[k + 'Url'] = URL.createObjectURL(t.files[0]); if (v.frente && v.reverso) cgValidar(); else render(true); }
    if (t.id === 'dv-buscar' && ui.dv) { const o = getOp(String(t.value).split(' · ')[0].trim()); if (o) { dvDeOp(o); toast(`Datos de ${o.cliente} cargados`); render(true); } }
    if (t.id === 'dv-evfile' && t.files[0]) dvPdfEvolta(t.files[0]);
    if (t.dataset && t.dataset.dvimg && t.files[0]) dvImagen(t.files[0], t.dataset.dvimg);
  });
  /* ---- Actas y cargos: cargo de entrega de documentos (notaría, banco o propietario) y acceso rápido al acta de entrega ---- */
  let CG = [], cgUnsub = null, cgErr = '', cgListo = false, cgReintento = null;
  const CG_K = 'crm-mg-cargos';
  const CG_DOCS = ['Juego de minuta original', 'Cláusula adicional', 'Contrato de compraventa', 'Copia de DNI', 'Carta de aprobación del banco', 'Carta fianza', 'Testimonio'];
  const CG_REL = ['Propietario', 'Tercero autorizado', 'Personal de notaría', 'Personal del banco'];
  function cgLocal(guardar) { try { if (guardar) localStorage.setItem(CG_K, JSON.stringify(CG)); else CG = JSON.parse(localStorage.getItem(CG_K) || '[]'); } catch (e) { if (guardar) toast('No hay espacio en este navegador para guardar los cargos'); } }
  function stopCg() { clearTimeout(cgReintento); if (cgUnsub) { cgUnsub(); cgUnsub = null; } CG = []; cgErr = ''; cgListo = false; }
  function startCg() {
    stopCg(); if (!can('v_cargos')) return;
    cgUnsub = CL.listenCol('cargos', (ch) => { ch.forEach(c => { const i = CG.findIndex(x => x.id === c.id); if (c.type === 'removed') { if (i >= 0) CG.splice(i, 1); } else if (i >= 0) CG[i] = c.data; else CG.push(c.data); }); cgErr = ''; cgListo = true; scheduleRender(); },
      (e) => { cgUnsub = null; cgReintento = setTimeout(() => { if (cloudState === 'ready') startCg(); }, 20000); cgErr = e && e.code === 'permission-denied' ? 'Los cargos aún no están activados en Firebase (falta actualizar las reglas).' : 'No se pudieron cargar los cargos.'; scheduleRender(); });
  }
  async function cgGuardar(c) { if (CL.enabled) { await CL.setDoc('cargos', c.id, c); if (!cgUnsub) startCg(); } const i = CG.findIndex(x => x.id === c.id); if (i >= 0) CG[i] = c; else CG.push(c); if (!CL.enabled) cgLocal(true); }
  const cgNuevo = () => ({ id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), tipo: 'notaria', dest: '', abogado: '', banco: '', items: [], docs: [{ n: '1', t: 'Juego de minuta original' }], rec: { nombre: '', dni: '', rel: '' }, obs: '', formato: 2 });
  const cgDraft = () => ui.cg || (ui.cg = cgNuevo());
  const cgCodigo = () => { const d = iso(today()).replace(/-/g, ''), re = new RegExp('^CG-' + d + '-(\\d+)(?:-[A-Z]{2})?$'); const n = Math.max(0, ...CG.map(x => Number((re.exec(x.codigo || '') || [])[1] || 0))); return `CG-${d}-${String(n + 1).padStart(3, '0')}${sufOff()}`; };
  const cgOpDni = (dni) => S.ops.find(o => String(o.dni || '').replace(/\D/g, '') === dni) || null;
  function cgDestDe(o, c) { // la notaría, el abogado o el ejecutivo y el banco salen del cliente, si aún están vacíos
    const put = (k, v) => { if (!c[k] && v) c[k] = v; };
    if (c.tipo === 'notaria') { put('dest', o.con_notaria); put('abogado', o.con_abogado); }
    if (c.tipo === 'banco') { put('dest', o.banco); put('abogado', o.ejecBanco); }
    put('banco', o.banco);
  }
  function cgAgregarOp(o) {
    const c = cgDraft(); if (c.items.some(x => x.opId === o.id)) { toast(`${o.cliente} ya está en el cargo`); return false; }
    c.items.push({ opId: o.id, proyecto: o.proyecto || '', unidad: o.unidad || '', propietario: o.cliente || '' }); cgDestDe(o, c); return true;
  }
  // validación del DNI con sus dos caras (las fotos solo viven en esta pantalla: no se guardan)
  function cgValAbrir(para) { cgValCerrar(); ui.cgVal = { para }; render(true); }
  function cgValCerrar() { const v = ui.cgVal; if (v) ['frenteUrl', 'reversoUrl'].forEach(k => v[k] && URL.revokeObjectURL(v[k])); ui.cgVal = null; }
  async function cgValidar() {
    const v = ui.cgVal; if (!v || !v.reverso) return toast('Falta la foto del reverso');
    v.err = ''; v.res = null; v.aviso = ''; v.cargando = 'Leyendo el DNI… (la primera vez tarda unos segundos)'; render(true);
    try { v.res = await CARGO.validar(v.frente, v.reverso, cgOpDni, (t) => { v.cargando = t; render(true); }); cgAplicar(v); }
    catch (e) { console.error(e); v.err = e.message; }
    v.cargando = ''; render(true);
  }
  function cgAplicar(v) {
    const c = cgDraft(), r = v.res, o = r.cliente, obs = r.ok ? 'DNI validado' : 'DNI validado con observaciones (revisa la lista)';
    if (v.para === 'cli' && o) { cgAgregarOp(o); v.aviso = `<span><b>${obs} · es cliente del CRM:</b> ${esc(o.cliente)} (${esc([o.proyecto, o.unidad].filter(Boolean).join(' · '))}). Se completaron solos el proyecto, la unidad y el propietario${c.tipo === 'notaria' ? ', y la notaría, el abogado y el banco si estaban vacíos' : c.tipo === 'banco' ? ', y el banco y el ejecutivo si estaban vacíos' : ''}.</span><a class="btn sm" href="#/cliente/${encodeURIComponent(o.id)}">Ver ficha</a>`; return; }
    c.rec = { nombre: o ? o.cliente : r.nombre, dni: r.dni, rel: o ? 'Propietario' : (c.rec.rel || 'Tercero autorizado') };
    v.aviso = o ? `<span><b>${obs} · es cliente del CRM:</b> ${esc(o.cliente)}. Se llenaron nombre y DNI de quien recibe.</span>`
      : `ℹ<span><b>${obs} · no es cliente del CRM:</b> ${esc(r.nombre)} (DNI ${r.dni}) pasó a “Quién recibe” como ${esc(c.rec.rel.toLowerCase())}.</span>`;
  }
  function cgPanel(para) {
    const v = ui.cgVal; if (!v || v.para !== para) return '';
    const slot = (k, t) => `<label class="cg-slot ${v[k] ? 'ok' : ''}"><b>${t}</b>${v[k + 'Url'] ? `<img src="${v[k + 'Url']}" alt="${t}">` : '<span class="cg-ph small muted">Sin foto</span>'}<span class="small muted">${v[k] ? '✓ Foto cargada · Cambiar' : 'Tomar foto o elegir archivo'}</span><input type="file" accept="image/*" data-cgdni="${k}" hidden></label>`;
    const ic = { ok: '✓', info: 'ℹ', aviso: '' };
    const res = v.cargando ? `<p class="small muted">${esc(v.cargando)}</p>` : v.err ? `<p class="cg-err">${esc(v.err)}</p>`
      : v.res ? `<ul class="cg-chk">${v.res.checks.map(c => `<li class="${c.nivel}"><b>${ic[c.nivel]}</b><span>${c.txt}</span></li>`).join('')}</ul>` : '<p class="small muted">Carga las dos fotos y se valida solo. Que se vean completas, de frente y sin reflejos.</p>';
    return `<div class="cg-val">${slot('frente', '1. Anverso (frente)')}${slot('reverso', '2. Reverso')}<div class="cg-res"><b>Validación del DNI</b>${res}
      <div class="cg-vb"><button type="button" class="btn sm pri" data-act="cg-validar" ${v.reverso && !v.cargando ? '' : 'disabled'}>Validar</button><button type="button" class="btn sm" data-act="cg-val-cerrar">Cerrar</button></div></div></div>
      ${v.aviso ? `<div class="cg-ban ${v.res && v.res.ok ? 'ok' : 'warn'}">${v.aviso}</div>` : ''}`;
  }
  function vCargos() {
    const c = cgDraft(), U = (k, l, list) => `<label class="dv-f"><span>${l}</span><input data-cg="${k}" value="${esc(c[k])}" ${list ? `list="dl-${list}"` : ''} autocomplete="off"></label>`;
    const pill = (act, k, l, on) => `<button type="button" class="cg-pill ${on ? 'on' : ''}" data-act="${act}" data-k="${k}">${l}</button>`;
    const etq = c.tipo === 'banco' ? ['Banco', 'Ejecutivo o asesor de banco', 'banco', 'ejecBanco'] : c.tipo === 'notaria' ? ['Notaría', 'Abogado a cargo', 'notaria', 'abogado'] : ['Notaría y/o banco', 'Abogado o asesor de banco', '', ''];
    const items = c.items.map((x, i) => `<tr><td>${i + 1}</td><td><input data-cgi="${i}" data-k="proyecto" value="${esc(x.proyecto)}" aria-label="Proyecto"></td><td><input data-cgi="${i}" data-k="unidad" value="${esc(x.unidad)}" aria-label="Dpto / Est / Depo"></td><td><input data-cgi="${i}" data-k="propietario" value="${esc(x.propietario)}" aria-label="Propietario"></td><td><button type="button" class="cg-x" data-act="cg-item-del" data-i="${i}" title="Quitar">✕</button></td></tr>`).join('');
    const docs = c.docs.map((d, i) => `<div class="cg-doc"><input data-cgd="${i}" data-k="n" value="${esc(d.n)}" aria-label="Cantidad"><input data-cgd="${i}" data-k="t" value="${esc(d.t)}" aria-label="Documento" placeholder="Describe el documento"><button type="button" class="cg-x" data-act="cg-doc-del" data-i="${i}" title="Quitar">✕</button></div>`).join('');
    const chips = CG_DOCS.filter(t => !c.docs.some(d => d.t === t)).map(t => `<button type="button" class="cg-chip" data-act="cg-doc-add" data-t="${esc(t)}">+ ${esc(t)}</button>`).join('') + '<button type="button" class="cg-chip" data-act="cg-doc-add" data-t="">+ Otro…</button>';
    const L = [...CG].sort((a, b) => b.ts - a.ts).slice(0, 60), pend = CG.filter(x => !x.firmado).length;
    const hist = L.length ? `<div class="cg-tw"><table class="cg-t"><thead><tr><th>Emitido</th><th>Código</th><th>Para</th><th>Clientes</th><th>Estado</th></tr></thead><tbody>${L.map(x => `<tr>
        <td class="nowrap">${fechaHora(x.ts)}<div class="small muted">${esc(x.por || '')}</div></td><td class="nowrap"><b>${esc(x.codigo)}</b></td><td><span class="cg-tag">${esc(CARGO.DEST[x.tipo] || '')}</span> ${esc(x.dest || '')}</td>
        <td>${x.items.map(i => i.opId && getOp(i.opId) ? `<a href="#/cliente/${encodeURIComponent(i.opId)}">${esc(i.propietario)}</a>` : esc(i.propietario)).join(', ')}</td>
        <td>${x.firmado ? `<span class="cg-st r">Recibido ${fdate(x.firmado.fecha)}${x.firmado.nombre ? ' · ' + esc(x.firmado.nombre) : ''}</span>` : '<span class="cg-st p">Falta cargo firmado</span>'}<div class="cg-ac">${x.firmado ? (x.firmado.foto ? `<button class="btn sm" data-act="cg-foto" data-id="${x.id}">Ver foto</button>` : '') : `<button class="btn sm pri" data-act="cg-firmado" data-id="${x.id}">Registrar cargo firmado</button>`}<button class="btn sm" data-act="cg-reimprimir" data-id="${x.id}">Reimprimir</button></div></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${cgErr ? esc(cgErr) : cgListo || !CL.enabled ? 'Aún no hay cargos emitidos.' : 'Cargando…'}</div>`;
    return `${pageHead('Actas y cargos', 'Emite en un minuto el cargo de entrega de documentos o el acta de entrega de la unidad, con los datos del CRM ya llenos.', '',
        'El <b>cargo</b> se imprime en una hoja A4: arriba el <b>original</b> (se queda con quien recibe) y abajo el <b>cargo</b> (regresa firmado y sellado al área). Cuando vuelva, toca <b>“Registrar cargo firmado”</b> y adjunta la foto. Con <b>“Validar DNI”</b> tomas foto a las dos caras del DNI: el CRM compara el frente con el reverso, revisa que esté vigente y, si es cliente, llena sus datos solo. Las fotos del DNI no se guardan. Cada cargo queda en la Actividad de cada cliente.')}
      <div class="cg-tiles"><button type="button" class="cg-tile on"><i></i><span><b>Cargo de entrega de documentos</b><small>Minutas, cláusulas y otros documentos a notaría, banco o propietario.</small></span></button>
        <button type="button" class="cg-tile" data-act="acta-elegir"><i></i><span><b>Acta de entrega de la unidad</b><small>Eliges al cliente y se abre el generador de actas ya lleno.</small></span></button></div>
      <div class="dv-form">
      <div class="card"><div class="card-b"><h3 class="dv-h">1. ¿A quién se entrega?</h3>
        <div class="cg-pills">${pill('cg-tipo', 'notaria', 'Notaría', c.tipo === 'notaria')}${pill('cg-tipo', 'banco', 'Banco', c.tipo === 'banco')}${pill('cg-tipo', 'propietario', 'Propietario o tercero autorizado', c.tipo === 'propietario')}</div>
        <div class="dv-grid">${U('dest', etq[0], etq[2])}${U('abogado', etq[1], etq[3])}${U('banco', 'Banco', 'banco')}</div>
        <p class="small muted cg-p">Se llenan solos con los datos del primer cliente que agregues. Puedes cambiarlos.</p></div></div>
      <div class="card"><div class="card-b"><h3 class="dv-h">2. Clientes del cargo</h3>
        <div class="cg-tools"><label class="dv-f cg-bus" for="cg-buscar"><span>Buscar cliente (nombre, DNI o unidad) y elegir de la lista</span><input id="cg-buscar" list="cgl-ops" placeholder="Escribe aquí…" autocomplete="off"></label>
          <button type="button" class="btn pri" data-act="cg-val" data-k="cli">Validar DNI (anverso y reverso)</button><button type="button" class="btn" data-act="cg-item-add">➕ Agregar fila a mano</button></div>
        ${cgPanel('cli')}
        ${c.items.length ? `<div class="cg-tw"><table class="cg-t cg-it"><thead><tr><th>Ítem</th><th>Proyecto</th><th>Dpto / Est / Depo</th><th>Propietario</th><th></th></tr></thead><tbody>${items}</tbody></table></div>` : '<div class="empty" style="padding:14px">Aún no hay clientes en este cargo.</div>'}
        <p class="small muted cg-p">Puedes poner varios clientes en un mismo cargo (por ejemplo, todas las minutas que van hoy a la misma notaría). Con el DNI: si es cliente del CRM se completa solo; si no lo es, su nombre y DNI pasan a “Quién recibe”.</p></div></div>
      <div class="card"><div class="card-b"><h3 class="dv-h">3. Se hace constar la entrega de</h3>${docs}<div class="cg-chips"><span class="small muted">Agregar:</span>${chips}</div>
        <label class="dv-f" style="margin-top:10px"><span>Observación (opcional)</span><input data-cg="obs" value="${esc(c.obs)}" autocomplete="off"></label></div></div>
      <div class="card"><div class="card-b"><h3 class="dv-h">4. Quién recibe <span class="small muted" style="font-weight:400">(opcional: si lo dejas vacío, sale con líneas para llenar a mano)</span></h3>
        <div class="cg-tools" style="margin-bottom:10px"><button type="button" class="btn pri" data-act="cg-val" data-k="rec">Validar DNI de quien recibe (anverso y reverso)</button>${c.items.length ? '<button type="button" class="btn" data-act="cg-mismo">Es el mismo propietario</button>' : ''}</div>
        ${cgPanel('rec')}
        <div class="dv-grid" style="margin-top:10px"><label class="dv-f"><span>Nombres y apellidos</span><input data-cgr="nombre" value="${esc(c.rec.nombre)}" autocomplete="off"></label><label class="dv-f"><span>DNI</span><input data-cgr="dni" value="${esc(c.rec.dni)}" inputmode="numeric" autocomplete="off"></label>
          <label class="dv-f"><span>Relación</span><select data-cgr="rel"><option value=""></option>${CG_REL.map(r => `<option ${c.rec.rel === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label></div></div></div>
      <div class="card"><div class="card-b"><h3 class="dv-h">5. Impresión</h3><div class="cg-pills">${pill('cg-fmt', '2', '2 por hoja: original + cargo (ahorra papel)', c.formato !== 1)}${pill('cg-fmt', '1', '1 por hoja', c.formato === 1)}</div>
        <p class="cg-note">El <b>original</b> se queda con quien recibe; el <b>cargo</b> regresa firmado al área como constancia. Si hay más de 6 clientes o documentos, sale uno por hoja para que entre todo. Se guarda con “Guardar como PDF” en la ventana de impresión.</p></div></div>
      <div class="dv-acc"><span class="small muted">Código: ${cgCodigo()}</span><button class="btn" data-act="cg-limpiar">Limpiar</button><button class="btn pri" data-act="cg-emitir">Emitir cargo (PDF)</button></div>
      <div class="card"><div class="card-h"><h2>Últimos cargos emitidos</h2><span class="small muted">${pend ? `<b>${pend}</b> por recibir firmado${pend > 1 ? 's' : ''}` : 'Al volver el cargo firmado, regístralo con la foto del cargo sellado.'}</span></div>${hist}</div>
      </div>
      <datalist id="cgl-ops">${S.ops.map(o => `<option value="${esc(o.id)} · ${esc(o.cliente || '')} · DNI ${esc(o.dni || '—')} · ${esc(o.proyecto || '')} ${esc(o.unidad || '')}"></option>`).join('')}</datalist>`;
  }
  async function cgEmitir() {
    const c = cgDraft(), docs = c.docs.filter(d => String(d.t || '').trim());
    if (!c.items.length) return toast('Agrega al menos un cliente');
    if (!docs.length) return toast('Indica qué documentos se entregan');
    if (c.tipo !== 'propietario' && !String(c.dest || '').trim()) return toast(`Escribe ${c.tipo === 'banco' ? 'el banco' : 'la notaría'}`);
    const out = { ...JSON.parse(JSON.stringify(c)), docs, codigo: cgCodigo(), ts: Date.now(), por: fullName(S.actor), usuario: S.actor, estado: 'pendiente' };
    try { await cgGuardar(out); } catch (e) { return toast('No se pudo guardar: ' + (e.code === 'permission-denied' ? 'los cargos aún no están activados en Firebase (falta actualizar las reglas)' : e.message)); }
    out.items.forEach(x => { if (x.opId) S.log.push({ ts: out.ts, usuario: S.actor, opId: x.opId, etapa: 'gen', campo: 'cargo', antes: '', despues: `${out.codigo} · Para: ${out.dest || CARGO.DEST[out.tipo]} · ${docs.map(d => `${d.n} ${d.t}`.trim()).join(', ')}` }); });
    save();
    try { CARGO.imprimir(out, { por: out.por, fecha: fdate(iso(today())) }); } catch (e) { toast('Cargo guardado, pero no se pudo abrir la impresión: usa Reimprimir'); }
    cgValCerrar(); ui.cg = null; toast(`✓ Cargo ${out.codigo} emitido`); render(true);
  }
  function cgFirmado(id) {
    const x = CG.find(y => y.id === id); if (!x) return;
    modal({ title: `Cargo firmado · ${x.codigo}`, ok: 'Registrar', body: `<div class="form"><label>Fecha en que se recibió firmado<input type="date" id="cgf-f" value="${iso(today())}"></label><label>Quién lo firmó (nombre)<input id="cgf-n" value="${esc((x.rec && x.rec.nombre) || '')}"></label><label>Foto del cargo firmado y sellado (recomendado)<input type="file" id="cgf-img" accept="image/*"></label></div>`,
      onOk: () => {
        const f = $('#cgf-f').value, nombre = $('#cgf-n').value.trim(), file = $('#cgf-img').files[0]; if (!f) { toast('Indica la fecha'); return false; }
        (async () => {
          let foto = ''; if (file) { try { foto = await bzImagen(file, 450000); } catch (e) { toast(e.message); } }
          const out = { ...x, estado: 'recibido', firmado: { fecha: f, nombre, foto, por: fullName(S.actor), ts: Date.now() } };
          try { await cgGuardar(out); } catch (e) { return toast('No se pudo guardar: ' + e.message); }
          out.items.forEach(i => { if (i.opId) S.log.push({ ts: Date.now(), usuario: S.actor, opId: i.opId, etapa: 'gen', campo: 'cargo', antes: x.codigo, despues: `Cargo firmado recibido el ${fdate(f)}${nombre ? ' · ' + nombre : ''}` }); });
          save(); toast('✓ Cargo firmado registrado'); render(true);
        })();
      } });
  }
  document.addEventListener('paste', (e) => { // pegar la captura del correo (o la constancia) en cualquier parte del formulario
    if (route().view !== 'devolucion' || !ui.dv) return; const img = [...((e.clipboardData && e.clipboardData.items) || [])].find(i => i.type.startsWith('image/'));
    if (img) { e.preventDefault(); dvImagen(img.getAsFile(), !ui.dv.solicitud ? 'solicitud' : !ui.dv.voucher ? 'voucher' : 'solicitud'); }
  });

  /* ---- Buzón: todos envían errores o sugerencias (con captura opcional); la jefatura los evalúa y responde.
     En la nube cada persona solo lee los suyos (reglas de Firebase); en modo local se guarda en este navegador. */
  let BZ = [], bzUnsub = null, bzErr = '', bzForm = { tipo: 'error', texto: '', img: '' };
  const BZ_K = 'crm-mg-buzon';
  const BZ_EST = { nuevo: ['Nuevo', 'rojo'], evaluando: ['En evaluación', 'amar'], resuelto: ['Resuelto', 'verde'], descartado: ['No aplica', 'gris'] };
  const bzNuevos = () => BZ.filter(x => x.estado === 'nuevo').length;
  function bzLocal(save) { try { if (save) localStorage.setItem(BZ_K, JSON.stringify(BZ)); else BZ = JSON.parse(localStorage.getItem(BZ_K) || '[]'); } catch (e) { if (save) toast('No hay espacio en este navegador para guardar la captura'); } }
  function stopBuzon() { if (bzUnsub) { bzUnsub(); bzUnsub = null; } BZ = []; bzErr = ''; }
  function startBuzon() {
    stopBuzon(); let primera = true;
    bzUnsub = CL.listenBuzon(isJefe() ? '' : me, (ch) => {
      ch.forEach(c => { const i = BZ.findIndex(x => x.id === c.id); if (c.type === 'removed') { if (i >= 0) BZ.splice(i, 1); return; }
        if (i >= 0) BZ[i] = c.data; else { BZ.push(c.data); if (!primera && isJefe() && c.data.email !== me) toast('Nuevo en el buzón: ' + (c.data.tipo === 'error' ? 'error reportado' : 'sugerencia') + ' de ' + c.data.autor); } });
      primera = false; bzErr = ''; scheduleRender();
    }, (e) => { bzErr = e && e.code === 'permission-denied' ? 'El buzón aún no está activado en Firebase (falta actualizar las reglas).' : 'No se pudo cargar el buzón.'; scheduleRender(); });
  }
  function bzImagen(file, max = 700000) { // reduce la captura (máx. 1400 px, JPEG) para que entre en la base de datos
    return new Promise((ok, no) => { const r = new FileReader(); r.onerror = () => no(r.error); r.onload = () => { const im = new Image(); im.onerror = () => no(new Error('El archivo no es una imagen')); im.onload = () => {
      const k = Math.min(1, 1400 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      let q = 0.8, d = c.toDataURL('image/jpeg', q); while (d.length > max && q > 0.35) { q -= 0.1; d = c.toDataURL('image/jpeg', q); } ok(d); }; im.src = r.result; }; r.readAsDataURL(file); });
  }
  async function bzAdjuntar(file) { try { bzForm.img = await bzImagen(file); toast('Captura adjunta'); } catch (e) { toast(e.message); } render(true); }
  async function bzEnviar() {
    const t = bzForm.texto.trim(); if (t.length < 5) return toast('Cuéntanos un poco más, en unas palabras');
    const it = { id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), tipo: bzForm.tipo, texto: t.slice(0, 2000), img: bzForm.img || '', autor: S.actor, email: me || '', ts: Date.now(), pantalla: (ui.lastView || '').replace(/^#\//, ''), estado: 'nuevo' };
    if (CL.enabled) { try { await CL.setDoc('buzon', it.id, it); } catch (e) { return toast('No se pudo enviar: ' + (e.code === 'permission-denied' ? 'el buzón aún no está activado en Firebase' : e.message)); } }
    else { BZ.push(it); bzLocal(true); }
    bzForm = { tipo: bzForm.tipo, texto: '', img: '' }; toast('✓ Enviado a la jefatura. ¡Gracias!'); render(true);
  }
  function bzActualizar(id, f) {
    const it = BZ.find(x => x.id === id); if (!it) return; const cambio = { ...f, tsResp: Date.now(), por: S.actor }; Object.assign(it, cambio);
    if (CL.enabled) CL.updateDoc('buzon', id, cambio).catch(e => toast('No se pudo guardar: ' + e.message)); else bzLocal(true);
  }
  function vBuzon() {
    const jefe = isJefe(), fh = (ts) => new Date(ts).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
    const mios = BZ.filter(x => jefe || (CL.enabled ? x.email === me : x.autor === S.actor)).sort((a, b) => b.ts - a.ts);
    const f = ui.bzF || 'abiertos', lista = jefe ? mios.filter(x => f === 'todos' || (f === 'abiertos' ? ['nuevo', 'evaluando'].includes(x.estado) : x.estado === f)) : mios;
    const chip = (e) => `<span class="badge ${(BZ_EST[e] || BZ_EST.nuevo)[1]}">${(BZ_EST[e] || BZ_EST.nuevo)[0]}</span>`;
    const tipoBtn = (k, ic, l, d) => `<button type="button" class="bz-tipo ${bzForm.tipo === k ? 'on' : ''}" data-act="bz-tipo" data-val="${k}"><span class="bz-ic">${ic}</span><b>${l}</b><small>${d}</small></button>`;
    const card = (x) => `<div class="bz-it ${x.estado === 'nuevo' && jefe ? 'nuevo' : ''}">
      <div class="bz-h"><span class="bz-ic">${x.tipo === 'error' ? '' : ''}</span><b>${x.tipo === 'error' ? 'Error' : 'Sugerencia'}</b>${chip(x.estado)}<span class="small muted">${esc(x.autor || '')} · ${fh(x.ts)}${x.pantalla ? ' · pantalla: ' + esc(x.pantalla) : ''}</span></div>
      <p class="bz-t">${esc(x.texto)}</p>
      ${x.img ? `<button type="button" class="bz-th" data-act="bz-ver" data-id="${x.id}"><img src="${x.img}" alt="Captura enviada por ${esc(x.autor || '')}"><span>Ver captura</span></button>` : ''}
      ${jefe ? `<div class="bz-j"><label class="small muted">Estado <select data-bzest="${x.id}">${Object.entries(BZ_EST).map(([k, [l]]) => `<option value="${k}" ${x.estado === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <textarea id="bzr-${x.id}" rows="2" maxlength="1000" placeholder="Respuesta para ${esc((x.autor || '').split(' ')[0])} (opcional)">${esc(x.resp || '')}</textarea>
        <div class="bz-jb"><button class="btn sm pri" data-act="bz-resp" data-id="${x.id}">Guardar respuesta</button>${isAdmin() ? `<button class="btn sm" data-act="bz-del" data-id="${x.id}">Eliminar</button>` : ''}</div></div>`
        : x.resp ? `<div class="bz-r"><b>Respuesta de la jefatura:</b> ${esc(x.resp)}</div>` : ''}
    </div>`;
    const filtros = [['abiertos', 'Por atender'], ['nuevo', 'Nuevos'], ['evaluando', 'En evaluación'], ['resuelto', 'Resueltos'], ['descartado', 'No aplica'], ['todos', 'Todos']];
    return `${pageHead('Buzón', jefe ? 'Errores y sugerencias del equipo. Evalúa, responde y marca su estado.' : 'Reporta un error o envía una idea. Le llega a la jefatura con tu nombre.')}
    ${bzErr ? `<div class="ev-falta" style="margin-bottom:12px">${esc(bzErr)}</div>` : ''}
    <div class="card"><div class="card-b bz-form">
      <div class="bz-tipos">${tipoBtn('error', '', 'Reportar un error', 'Algo no funciona o sale un mensaje extraño')}${tipoBtn('sugerencia', '', 'Enviar una sugerencia', 'Una idea para mejorar el CRM')}</div>
      <label class="bz-l" for="bz-texto">${bzForm.tipo === 'error' ? '¿Qué pasó? Cuéntanos qué estabas haciendo y qué mensaje salió.' : '¿Qué te gustaría mejorar o agregar?'}</label>
      <textarea id="bz-texto" rows="4" maxlength="2000" autocomplete="off" placeholder="${bzForm.tipo === 'error' ? 'Ej.: al guardar la fecha de firma en Contratos sale un error en rojo…' : 'Ej.: sería útil ver los vencimientos de esta semana en Mi día…'}">${esc(bzForm.texto)}</textarea>
      <div class="bz-cap">${bzForm.img ? `<img src="${bzForm.img}" alt="Captura adjunta"><button type="button" class="btn sm" data-act="bz-quitar">Quitar captura</button>` : `<b>Adjunta una captura</b> (opcional): pégala con <b>Ctrl + V</b> o <label class="bz-file">elige un archivo<input type="file" id="bz-file" accept="image/*" style="display:none"></label>`}</div>
      <div class="bz-acc"><span class="small muted">Se envía con tu nombre, la fecha y la pantalla donde estabas.</span><button class="btn pri" data-act="bz-enviar">Enviar</button></div>
    </div></div>
    <h2 class="sec">${jefe ? 'Bandeja de la jefatura' : 'Mis envíos'}</h2>
    ${jefe ? `<div class="bz-fil">${filtros.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="bz-f" data-val="${k}">${l}</button>`).join('')}</div>` : ''}
    <div class="bz-list">${lista.length ? lista.map(card).join('') : `<div class="empty">${jefe ? 'No hay mensajes en esta lista.' : 'Aún no has enviado nada. Cuando lo hagas, aquí verás su estado y la respuesta.'}</div>`}</div>`;
  }
  document.addEventListener('input', (e) => { if (e.target.id === 'bz-texto') bzForm.texto = e.target.value; });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'bz-file' && e.target.files[0]) bzAdjuntar(e.target.files[0]);
    if (e.target.dataset && e.target.dataset.bzest) { bzActualizar(e.target.dataset.bzest, { estado: e.target.value }); toast('Estado actualizado'); render(true); }
  });
  document.addEventListener('paste', (e) => { // pegar una captura en cualquier parte del buzón
    if (route().view !== 'buzon') return; const img = [...((e.clipboardData && e.clipboardData.items) || [])].find(i => i.type.startsWith('image/'));
    if (img) { e.preventDefault(); bzAdjuntar(img.getAsFile()); }
  });

  /* ================= router ================= */
  function route() { const [, view, arg] = location.hash.slice(1).split('/'); return { view: view || 'resumen', arg: arg ? decodeURIComponent(arg) : '' }; }
  function navHtml(r) {
    const all = rows();
    const item = (href, label, extra, on, dot) => `<a href="${href}" class="${on ? 'on' : ''}">${dot ? `<span class="dot" style="background:${dot}"></span>` : ''}${label}${extra || ''}</a>`;
    const venc = agenda().filter(a => a.cat === 'vencido').length;
    const cfAlerta = S.ops.filter(o => esCarta(o) && ['venc', 'pronto'].includes(cfEstado(o).k)).length; // cartas vencidas o por vencer
    const insAlerta = all.filter(r => enFormalizacion(r) && INS_GRUPO[insEstado(r.o)] === 'obs').length; // inscripciones observadas o sin respuesta
    const I = { ins: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13l2 2 4-4"/></svg>', cf: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>', ops: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>', help: IC.help, act: '<svg viewBox="0 0 24 24"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>', home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>', sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>', users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M17 5a3.5 3.5 0 0 1 0 7M22 21c0-3-2-5-5-5.5"/></svg>', cli: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h10M7 17h6"/></svg>', cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></svg>', cfg: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/></svg>' };
    const nvS = (() => { try { return JSON.parse(localStorage.getItem('crm-mg-nav') || '{}'); } catch (e) { return {}; } })();
    const abierto = (k, def, on) => on || (nvS[k] === undefined ? def : !!nvS[k]);
    const ic = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
    const rsAct = rsCasos().filter(x => !rsCerrada(x.r)), nRs = rsAct.length, nRsRojo = rsAct.some(x => rsFases(x.r).some(f => f.enCurso && f.sem === 'rojo'));
    const nDev = DV.filter(x => x.estado === 'Pendiente' || x.estado === 'Programada').length, nCg = CG.filter(x => !x.firmado).length;
    const A = (cond, href, icon, label, extra, on) => cond ? { on, html: item(href, icon + label, extra, on) } : null;
    const grupo = (k, titulo, L, def, badge) => { L = L.filter(Boolean); if (!L.length) return ''; const on = L.some(x => x.on);
      return `<details class="nav-g" data-g="${k}" ${abierto(k, def, on) ? 'open' : ''}><summary>${titulo}${badge ? `<span class="cnt hot">${badge}</span>` : ''}</summary>${L.map(x => x.html).join('')}</details>`; };
    const arriba = [A(true, '#/resumen', I.home, 'Inicio', '', r.view === 'resumen'), A(can('v_mi'), '#/mi', I.sun, 'Mi día', '', r.view === 'mi'),
      A(can('v_clientes'), '#/cobrar', ic('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'), 'A quién cobrar', '', r.view === 'cobrar'),
      A(can('v_agenda'), '#/agenda', I.cal, 'Agenda', venc ? `<span class="cnt hot">${venc}</span>` : '', r.view === 'agenda'),
      A(can('v_clientes'), '#/clientes', I.cli, 'Clientes', `<span class="cnt">${all.length}</span>`, r.view === 'clientes' || r.view === 'cliente')].filter(Boolean).map(x => x.html).join('');
    const etapas = primeraEtapa() ? grupo('etapas', 'Etapas', STAGES.filter(st => verEtapa(st.key)).map(st => { const n = all.filter(x => x.d.etapa === st.key).length, on = r.view === 'etapa' && r.arg === st.key; return { on, html: item('#/etapa/' + st.key, `${st.n}. ${st.name}`, `<span class="cnt">${n}</span>`, on, colVar(st.key)) }; }), true) : '';
    const reportes = grupo('rep', 'Reportes', [A(can('v_ops'), '#/operaciones', I.ops, 'Resumen de operaciones', '', r.view === 'operaciones'), A(can('v_tiempos'), '#/tiempos', ic('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>'), 'Tiempos y productividad', '', r.view === 'tiempos'),
      A(can('v_carga'), '#/carga', ic('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'), 'Carga del equipo', '', r.view === 'carga'), A(can('v_mi'), '#/labores', ic('<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m9 14 2 2 4-4"/>'), 'Resumen de labores', '', r.view === 'labores'),
      A(can('v_ops'), '#/ingresos', ic('<path d="M12 3v13m0 0-5-5m5 5 5-5M4 21h16"/>'), 'Ingresos nuevos', '', r.view === 'ingresos'), A(can('v_actividad'), '#/actividad', I.act, 'Actividad', '', r.view === 'actividad'), A(can('v_config'), '#/campos', ic('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'), 'Uso de campos', '', r.view === 'campos')], false);
    const tramites = grupo('tram', 'Trámites', [A(can('v_cartas'), '#/cartas', I.cf, 'Cartas fianza', cfAlerta ? `<span class="cnt hot">${cfAlerta}</span>` : '', r.view === 'cartas'), A(can('v_ins'), '#/inscripciones', I.ins, 'Inscripciones', insAlerta ? `<span class="cnt hot">${insAlerta}</span>` : '', r.view === 'inscripciones'),
      A(can('v_cargos'), '#/cargos', ic('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>'), 'Actas y cargos', nCg ? `<span class="cnt">${nCg}</span>` : '', r.view === 'cargos'),
      A(can('v_clientes'), '#/resoluciones', ic('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M9 14l2 2 4-4"/>'), 'Resoluciones y cartas', nRs ? `<span class="cnt${nRsRojo ? ' hot' : ''}">${nRs}</span>` : '', r.view === 'resoluciones'), A(can('v_dev'), '#/devoluciones', ic('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'), 'Devoluciones', nDev ? `<span class="cnt">${nDev}</span>` : '', r.view === 'devoluciones' || r.view === 'devolucion')], false, cfAlerta + insAlerta);
    const ajustes = grupo('adm', 'Equipo y ajustes', [A(can('v_equipo'), '#/usuarios', I.users, 'Equipo', '', r.view === 'usuarios' || r.view === 'usuario'),
      A(true, '#/buzon', ic('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>'), 'Buzón', isJefe() && bzNuevos() ? `<span class="cnt hot">${bzNuevos()}</span>` : '', r.view === 'buzon'),
      A(true, '#/ayuda', I.help, 'Ayuda', '', r.view === 'ayuda'), A(can('v_config'), '#/config', I.cfg, 'Configurar', '', r.view === 'config')], false, isJefe() ? bzNuevos() || 0 : 0);
    return `${arriba}${etapas}${reportes}${tramites}${ajustes}`;
  }
  function tabbarHtml(r) {
    const t = (href, ic, l, on, act) => `<a href="${href}" class="${on ? 'on' : ''}" ${act ? `data-act="${act}"` : ''}>${ic}<span>${l}</span></a>`;
    const svg = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
    return [t('#/resumen', svg('<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>'), 'Inicio', r.view === 'resumen'),
      can('v_mi') && t('#/mi', svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'), 'Mi día', r.view === 'mi'),
      can('v_clientes') && t('#/clientes', svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h10M7 17h6"/>'), 'Clientes', r.view === 'clientes' || r.view === 'cliente'),
      can('v_agenda') && t('#/agenda', svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>'), 'Agenda', r.view === 'agenda'),
      t('javascript:void 0', svg('<path d="M4 6h16M4 12h16M4 18h16"/>'), 'Más', false, 'nav-toggle')].filter(Boolean).join('');
  }
  const slugL = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  // lista de sugerencias del campo: los ejecutivos del banco del cliente y los abogados de su notaría
  const listaDe = (op, f) => f.k === 'ejecBanco' && op.banco ? 'ejecBanco-' + slugL(op.banco) : f.k === 'con_abogado' && op.con_notaria ? 'abogado-' + slugL(op.con_notaria) : f.list;
  function renderDatalists() {
    const dl = (id, vals) => `<datalist id="dl-${id}">${vals.map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
    $('#dls').innerHTML = dl('proyecto', uniq(o => o.proyecto)) + dl('vendedor', uniq(o => o.vendedor)) + dl('jefeVentas', uniq(o => o.jefeVentas)) + dl('banco', uniq(o => o.banco)) + dl('empresa', uniq(empresaDe)) + dl('notaria', uniq(o => o.con_notaria)) + dl('abogado', uniq(o => o.con_abogado)) + dl('ejecBanco', uniq(o => o.ejecBanco))
      + uniq(o => o.banco).map(b => dl('ejecBanco-' + slugL(b), uniq(o => o.banco === b && o.ejecBanco))).join('') + uniq(o => o.con_notaria).map(n => dl('abogado-' + slugL(n), uniq(o => o.con_notaria === n && o.con_abogado))).join('');
  }
  let lastKey = '';
  /* Pantallas largas (Configuración, Ayuda, Mi día): las secciones quedan plegadas y se recuerda cuáles abrió la persona */
  function plegarVista(r) {
    const v = $('#view'); if (!v || !['config', 'ayuda', 'mi', 'tiempos', 'cargos', 'carga', 'usuarios', 'operaciones'].includes(r.view)) return; ui.fold = ui.fold || {};
    const mk = (key) => { const d = document.createElement('details'); d.open = !!ui.fold[key]; d.addEventListener('toggle', () => { ui.fold[key] = d.open; }); return d; };
    let n = 0;
    if (r.view === 'operaciones') { const c = v.querySelector('.ea-card .card-b'), t = c && c.querySelector('.ea-g');
      if (c && t && !c.closest('details')) { const d = mk('op:ea'); d.className = 'fe'; const sm = document.createElement('summary'); sm.textContent = 'Ver los 3 pasos de la actualización'; d.appendChild(sm);
        const rest = []; let x = c.querySelector('.rs-top').nextElementSibling; while (x) { rest.push(x); x = x.nextElementSibling; } rest.forEach(e => d.appendChild(e)); c.appendChild(d); }
      return; }
    if (r.view === 'usuarios') { const dc = $$('#view .card').find(c => /^Datos completos/.test((c.querySelector(':scope > .card-h') || {}).textContent || ''));
      if (dc) { const h = dc.querySelector(':scope > .card-h'), d = mk('us:dc'); d.className = dc.className + ' fold'; const sm = document.createElement('summary'); sm.className = h.className; while (h.firstChild) sm.appendChild(h.firstChild); h.replaceWith(); d.appendChild(sm); while (dc.firstChild) d.appendChild(dc.firstChild); dc.replaceWith(d); }
      const g = $$('#view > h2').find(h => /^Gestionar equipo/.test(h.textContent));
      if (g && g.nextElementSibling) { const d = mk('us:ge'); d.className = 'fold-sec'; const sm = document.createElement('summary'); sm.className = 'sec'; sm.textContent = 'Gestionar equipo (editar o quitar personas)'; d.appendChild(sm); g.before(d); d.appendChild(g.nextElementSibling); g.replaceWith(); }
      return; }
    if (r.view === 'tiempos' || r.view === 'carga') {
      const vac = $$('#view .tp-card').filter(c => !c.querySelector('table') && c.querySelector('.empty'));
      if (vac.length > 1) { const d = mk('tp:vacios'); d.className = 'card fold'; const sm = document.createElement('summary'); sm.className = 'card-h';
        sm.innerHTML = `<h2>${r.view === 'carga' ? 'Sin casos por ahora' : 'Tramos sin datos todavía'} (${vac.length})</h2><span class="small muted">Se llenan solos cuando se registren las fechas en la ficha</span>`; d.appendChild(sm);
        const b = document.createElement('div'); b.className = 'card-b'; b.innerHTML = '<ul class="small" style="margin:0;padding-left:18px">' + vac.map(c => `<li><b>${c.querySelector('h2').innerHTML}</b>: ${c.querySelector('.empty').innerHTML}</li>`).join('') + '</ul>'; d.appendChild(b);
        vac[0].before(d); vac.forEach(c => c.replaceWith()); }
      $$('#view .tp-card').forEach(c => { const h = c.querySelector(':scope > .card-h'); if (!h || !/^Tendencia/.test(h.textContent)) return;
        const d = mk('tp:tend'); d.className = c.className + ' fold'; const sm = document.createElement('summary'); sm.className = h.className; while (h.firstChild) sm.appendChild(h.firstChild); h.replaceWith(); d.appendChild(sm); while (c.firstChild) d.appendChild(c.firstChild); c.replaceWith(d); });
      return;
    }
    if (r.view === 'cargos') { $$('#view .card').forEach(c => { const h = c.querySelector(':scope > .card-b > h3.dv-h'); if (!h || !/^[45]\./.test(h.textContent.trim())) return;
      const d = mk('cg:' + h.textContent.trim()[0]); d.className = c.className + ' fold'; const sm = document.createElement('summary'); sm.className = 'card-h'; sm.innerHTML = '<h2 style="font-size:15px">' + h.innerHTML + '</h2>'; h.replaceWith(); d.appendChild(sm); while (c.firstChild) d.appendChild(c.firstChild); c.replaceWith(d); }); return; }
    if (r.view === 'config') $$('#view .card').forEach(c => { const h = c.querySelector(':scope > .card-h'); if (!h || c.closest('details')) return;
      const d = mk('config:' + (n++)); d.className = c.className + ' fold'; const sm = document.createElement('summary'); sm.className = h.className; while (h.firstChild) sm.appendChild(h.firstChild); h.remove(); d.appendChild(sm); while (c.firstChild) d.appendChild(c.firstChild); c.replaceWith(d); });
    else [...v.querySelectorAll('h2.sec')].forEach(h => { if (r.view === 'mi' && !/Datos completos/.test(h.textContent)) return;
      const d = mk(r.view + ':' + (n++)), sm = document.createElement('summary'); d.className = 'fold-sec'; sm.className = 'sec'; sm.innerHTML = h.innerHTML; d.appendChild(sm);
      const body = []; let x = h.nextElementSibling; while (x && !x.matches('h2.sec')) { body.push(x); x = x.nextElementSibling; }
      h.before(d); body.forEach(b => d.appendChild(b)); h.remove(); });
  }
  function render(keepScroll) {
    if (!gateCheck()) return;
    const r = route(); let html;
    if (r.view !== 'buzon') ui.lastView = location.hash; // para saber en qué pantalla estaba quien reporta
    if (!S.ops.length && r.view !== 'config') html = `${pageHead('Bienvenida', 'Todavía no hay datos cargados.')}<div class="card"><div class="card-b"><p>Importa tu Excel <b>SEGUIMIENTOS.xlsx</b> (hoja BASE_MAESTRA) o un respaldo desde <a href="#/config">Configuración</a>.</p></div></div>`;
    else {
      try {
        html = (VIEW_PERM[r.view] && !can(VIEW_PERM[r.view])) ? vSinAcceso() : r.view === 'mi' ? vMiDia() : r.view === 'labores' ? vLabores() : r.view === 'ingresos' ? vIngresos() : r.view === 'evolta' ? vEvoltaIr(r.arg) : r.view === 'cobrar' ? vCobrar() : r.view === 'campos' ? vCampos() : r.view === 'etapa' && STAGE[r.arg] ? vEtapa(r.arg) : r.view === 'usuarios' ? vUsuarios() : r.view === 'usuario' ? vUsuario(r.arg) : r.view === 'clientes' ? vClientes()
          : r.view === 'cliente' ? vCliente(r.arg) : r.view === 'agenda' ? vAgenda() : r.view === 'operaciones' ? vOperaciones() : r.view === 'tiempos' ? vTiempos() : r.view === 'carga' ? vCarga() : r.view === 'cartas' ? vCartas() : r.view === 'inscripciones' ? vInscripciones() : r.view === 'actividad' ? vActividad() : r.view === 'buzon' ? vBuzon() : r.view === 'devoluciones' ? vDevoluciones() : r.view === 'resoluciones' ? vResoluciones() : r.view === 'cargos' ? vCargos() : r.view === 'devolucion' ? vDevolucion(r.arg) : r.view === 'ayuda' ? vAyuda() : r.view === 'config' ? vConfig() : vResumen();
      } catch (e) { console.error(e); html = `<div class="empty">Error al mostrar la vista: ${esc(e.message)}</div>`; }
    }
    $('#view').innerHTML = html;
    $('#nav').innerHTML = navHtml(r); $('#tabbar').innerHTML = tabbarHtml(r);
    const key = location.hash;
    if (!keepScroll && key !== lastKey) window.scrollTo(0, 0);
    lastKey = key;
    plegarVista(r);
    renderDatalists(); renderTop(); applyPerms();
    if (!ui.avisosVistos && (!CL.enabled || cloudState === 'ready')) { ui.avisosVistos = true; setTimeout(avisosDelDia, 1200); }
    $('.side').classList.remove('open');
  }
  /* ---- Avisos: los pendientes de cada persona (y de todo el equipo para la jefatura), en un solo lugar ---- */
  function avisosDe(n) {
    const out = [], add = (nivel, ic, txt, go, cnt) => { if (cnt === 0) return; out.push({ nivel, ic, txt, go, cnt: cnt || 1 }); };
    const u = user(n); if (!u) return out;
    const k = u.stage, jefe = isJefe(n), abiertos = rows().filter(r => r.d.etapa !== 'cerrado');
    const mios = jefe ? abiertos : abiertos.filter(r => r.d.owner[k] === n && r.d.state[k] === 'actual');
    const pl = (c, a, b) => `${c} ${c === 1 ? a : b}`;
    // expedientes urgentes y en riesgo
    const urg = mios.filter(r => r.d.alerta === 'Inmediato').length, rie = mios.filter(r => r.d.alerta === 'Por acumulación').length;
    add('rojo', '', `${pl(urg, 'expediente urgente', 'expedientes urgentes')}${jefe ? ' en el área' : ''}`, jefe ? '#/clientes' : '#/mi', urg);
    add('amar', '', `${pl(rie, 'expediente en riesgo', 'expedientes en riesgo')}${jefe ? ' en el área' : ''}`, jefe ? '#/clientes' : '#/mi', rie);
    // compromisos de seguimiento
    const ag = agenda(jefe ? null : n), venc = ag.filter(x => x.cat === 'vencido').length, hoy = ag.filter(x => x.cat === 'hoy').length;
    add('rojo', '', `${pl(venc, 'compromiso vencido', 'compromisos vencidos')}`, '#/agenda', venc);
    add('amar', '', `${pl(hoy, 'compromiso para hoy', 'compromisos para hoy')}`, '#/agenda', hoy);
    // datos obligatorios vacíos
    const Q = calidadDatos(), yo = Q.filas.find(f => f.name === n), falt = jefe ? Q.req - Q.ok : (yo ? yo.items.length : 0);
    add('amar', '', `${pl(falt, 'dato obligatorio vacío', 'datos obligatorios vacíos')}${jefe ? ' en el equipo' : ''}`, jefe ? '#/usuarios' : '#/mi', falt);
    // tiempos fuera de meta en lo que lleva la persona
    const quienTramo = { cob: 'cob_asistente', val: 'con_asistente', clc: 'con_asistente', rl: 'con_asistente' };
    const venTr = Object.keys(TRAMOS).flatMap(t => rows(true).map(r => r.o).filter(o => jefe || (quienTramo[t] && o[quienTramo[t]] === n)).map(o => ({ t, x: tramo(o, t) }))).filter(z => z.x.enCurso && z.x.sem === 'rojo').length;
    add('rojo', '', `${pl(venTr, 'tramo abierto pasó', 'tramos abiertos pasaron')} su meta de tiempo`, '#/tiempos', venTr);
    // cláusulas con fechas por confirmar
    const fc = S.ops.filter(o => o.con_clFechasOk && o.con_clFechasOk !== 'Sí' && (jefe || o.con_asistente === n)).length;
    add('amar', '', `${pl(fc, 'cláusula con fechas', 'cláusulas con fechas')} por confirmar`, jefe ? '#/etapa/con' : '#/mi', fc);
    // cartas de aprobación por vencer
    const cv = cartasPorVencer().filter(x => jefe || x.o.cob_asistente === n || x.o.con_asistente === n).length;
    add('rojo', '', `${pl(cv, 'carta de aprobación vence', 'cartas de aprobación vencen')} en 15 días o menos`, '#/tiempos', cv);
    // devoluciones
    const dv = (typeof DV !== 'undefined' ? DV : []).filter(x => (jefe || dvGestor(x) === n)).map(dvTiempo).filter(t => t && t.enCurso && t.sem === 'rojo').length;
    add('rojo', '↩', `${pl(dv, 'devolución pasó', 'devoluciones pasaron')} su meta de atención`, '#/devoluciones', dv);
    // actualización semanal de Evolta
    if (can('a_import')) { const U = S.params.evUlt || {}, ul = [U.ventas, U.depositos].filter(Boolean).sort()[0], dd = (U.ventas && U.depositos) ? evDiasDesde(ul) : 99; add('amar', '', dd > 7 ? 'Toca la actualización semanal desde Evolta (Reporte de Venta e Ingreso por Depósito)' : '', '#/operaciones', dd > 7 ? 1 : 0); }
    // resoluciones y cartas
    const rv = rsCasos().filter(x => (jefe || x.r.por === n) && rsFases(x.r).some(f => f.enCurso && f.sem === 'rojo')).length;
    add('rojo', '', `${pl(rv, 'resolución o carta pasó', 'resoluciones o cartas pasaron')} su meta de tiempo`, '#/resoluciones', rv);
    // cierres
    const obs = S.ops.filter(o => Object.values(o.cierres || {}).some(c => c.estado === 'observado' && c.firma && c.firma.por === n)).length;
    add('rojo', '↩', `${pl(obs, 'cierre observado', 'cierres observados')} por jefatura`, '#/mi', obs);
    if (jefe) {
      add('amar', '', `${pl(pendientesVB().length, 'cierre espera', 'cierres esperan')} tu V°B°`, '#/mi', pendientesVB().length);
      const ing = S.ops.filter(o => pendienteIngreso(o) && o.aprob.estado === 'pendiente').length;
      add('amar', '', `${pl(ing, 'cliente nuevo espera', 'clientes nuevos esperan')} tu aprobación`, '#/mi', ing);
      const cr = comprobantesRepetidos().length; add('rojo', '', `${pl(cr, 'comprobante de pago repetido', 'comprobantes de pago repetidos')}`, '#/mi', cr);
      const sob = cargaDatos().filas.filter(f => f.estado === 'alta').length; add('amar', '', `${pl(sob, 'persona sobrecargada', 'personas sobrecargadas')}`, '#/carga', sob);
      const bz = typeof bzNuevos === 'function' ? bzNuevos() : 0; add('info', '', `${pl(bz, 'mensaje nuevo', 'mensajes nuevos')} en el Buzón`, '#/buzon', bz);
      const nu = noUbicados().length; add('amar', '', `${pl(nu, 'dato no ubicado espera', 'datos no ubicados esperan')} tu decisión`, '#/mi', nu);
      if (respaldoPendiente()) add('rojo', '', 'Respaldo de la quincena pendiente', '#/resumen', 1);
    }
    const ord = { rojo: 0, amar: 1, info: 2 };
    return out.sort((a, b) => ord[a.nivel] - ord[b.nivel]);
  }
  // resumen del equipo para la jefatura: cuántos pendientes urgentes tiene cada persona
  function avisosEquipo() {
    return S.users.filter(u => STAGE[u.stage] && u.stage !== JEFATURA).map(u => { const A = avisosDe(u.name); return { u, A, rojos: A.filter(a => a.nivel === 'rojo').reduce((t, a) => t + a.cnt, 0), total: A.reduce((t, a) => t + a.cnt, 0) }; }).sort((a, b) => b.rojos - a.rojos || b.total - a.total);
  }
  function avisosPanel() {
    const A = avisosDe(S.actor), fila = (a) => `<a class="av-row ${a.nivel}" href="${a.go}" data-close><span class="av-ic">${a.ic}</span><span>${esc(a.txt)}</span><span class="av-go">Ver ›</span></a>`;
    const eq = isJefe() ? avisosEquipo() : [];
    modal({ title: 'Tus avisos', ok: 'Entendido', cancel: '', body: `${A.length ? `<div class="av-list">${A.map(fila).join('')}</div>` : '<div class="empty">No tienes pendientes. ¡Todo al día!</div>'}
      ${eq.length ? `<h3 style="margin:16px 0 6px">Pendientes de tu equipo</h3><div class="av-list">${eq.map(x => `<div class="av-row ${x.rojos ? 'rojo' : x.total ? 'amar' : 'ok'}"><span class="av-ic">${x.rojos ? '' : x.total ? '' : ''}</span><span><b>${esc(x.u.name)}</b> <span class="small muted">${x.total ? x.A.slice(0, 3).map(a => esc(a.txt)).join(' · ') : 'todo al día'}</span></span><span class="av-go">${x.total}</span></div>`).join('')}</div>` : ''}
      <p class="small muted" style="margin:12px 0 0">Los avisos se actualizan solos. Toca <b>Ver ›</b> para ir a resolverlos.</p>` });
    try { localStorage.setItem('crm-mg-avisos-' + S.actor, iso(today())); } catch (e) { }
  }
  let AVC = { D: null, actor: '', v: null }; // se recalcula solo cuando cambian los datos
  const avisosCuenta = () => { if (!S.actor) return { n: 0, rojo: false }; if (AVC.D === D && AVC.actor === S.actor && AVC.v) return AVC.v; const A = avisosDe(S.actor); AVC = { D, actor: S.actor, v: { n: A.reduce((t, a) => t + a.cnt, 0), rojo: A.some(a => a.nivel === 'rojo') } }; return AVC.v; };
  // la primera vez del día que la persona entra, se le muestran sus avisos
  function avisosDelDia() {
    if (!S.actor || !S.ops.length) return; let ya = ''; try { ya = localStorage.getItem('crm-mg-avisos-' + S.actor) || ''; } catch (e) { }
    if (ya === iso(today()) || $('#dlg').open) return;
    if (avisosDe(S.actor).length) avisosPanel(); else { try { localStorage.setItem('crm-mg-avisos-' + S.actor, iso(today())); } catch (e) { } }
  }

  function renderTop() {
    $('#gproy').innerHTML = `<option value="">Todos los proyectos</option>` + uniq(o => o.proyecto).map(p => `<option ${ui.proy === p ? 'selected' : ''}>${esc(p)}</option>`).join('');
    $('#actor').innerHTML = (CL.enabled ? S.users.filter(u => u.name === S.actor) : S.users).map(u => `<option ${u.name === S.actor ? 'selected' : ''}>${esc(u.name)}</option>`).join('');
    $('#actor').disabled = CL.enabled; $('#logoutBtn').hidden = !CL.enabled;
    const bell = $('#bellBtn'); if (bell) { let c = { n: 0 }; try { c = avisosCuenta(); } catch (e) { } bell.hidden = !S.actor; bell.querySelector('.cnt').textContent = c.n > 99 ? '99+' : c.n || ''; bell.querySelector('.cnt').hidden = !c.n; bell.classList.toggle('hot', !!c.rojo); bell.title = c.n ? `Tienes ${c.n} pendientes` : 'Sin pendientes'; }
    const nuevo = !CL.enabled && window.CRM_DATA && window.CRM_DATA.version && S.seedVersion !== window.CRM_DATA.version;
    if (ui.previewReal) { $('#banner').innerHTML = `<div class="banner">Estás probando el CRM como <b>${esc(S.actor)}</b>. <button class="btn sm" data-act="perm-back">Volver a mi usuario</button></div>`; return; }
    $('#banner').innerHTML = nuevo ? `<div class="banner">El repositorio tiene datos más recientes que los de este navegador. <button class="btn sm" data-act="reset">Cargar datos del repositorio</button> <button class="btn sm" data-act="dismiss-banner">Mantener los míos</button></div>` : '';
  }

  /* ================= exportación / importación ================= */
  function download(name, content, type) {
    const blob = content instanceof Blob ? content : new Blob([content], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  /* ---------- Excel de procesos e indicadores ---------- */
  const bdays = (a, b) => { let n = 0; for (let d = new Date(a); d <= b; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) { const w = d.getDay(); if (w && w < 6) n++; } return n; };
  const ESTADO = { culminada: 'Culminada', actual: 'En curso', porllegar: 'Por llegar', espera: 'En espera (bien futuro)' };
  function procesosRows() {
    const T = today(), P = S.params, out = [];
    rows().forEach(({ o, d }) => STAGES.forEach(s => {
      const k = s.key; let ini = '', fin = '', sla = null, aplica = true;
      if (k === 'cob') { ini = o.cob_fInicio; fin = o.cob_fCulm; sla = P.plazo; }
      else if (k === 'con') { ini = o.con_fValidacion; fin = o.con_fCulm || (d.done.con ? (o.con_fFirmaCliente > o.con_fFirmaRL ? o.con_fFirmaCliente : o.con_fFirmaRL) : ''); sla = P.plazo; }
      else if (k === 'fin') { if (o.fin_tipo === 'No aplica') aplica = false; else if (o.fin_tipoSolicitud === 'MINUTA DE LEVANTAMIENTO') { ini = o.fin_fDesembolso; fin = o.for_fFirmaMinuta; sla = P.slaMin; } else { ini = o.fin_fSolicitud; fin = o.fin_fEmision; sla = P.slaCF; } }
      else if (k === 'for') { ini = o.for_fInicio || o.for_fIngresoNotaria; if (o.for_bfReabierto && (!ini || o.for_bfReabierto > ini)) ini = o.for_bfReabierto; fin = o.for_fIndep; sla = P.slaNot; } // reabierto: el plazo corre desde la reapertura
      const st = d.state[k]; ini = ini || ''; fin = (st === 'culminada' && fin) ? fin : '';
      let dias = null; if (ini && fin) dias = Math.max(0, diff(pd(fin), pd(ini))); else if (ini && st === 'actual') dias = Math.max(0, diff(T, pd(ini)));
      let cumple = ''; if (dias != null && sla != null) cumple = fin ? (dias <= sla ? 'Sí' : 'No') : (dias <= sla ? 'En plazo' : 'Vencido');
      out.push({ o, d, k, stage: s, owner: d.owner[k], estado: aplica ? ESTADO[st] : 'No aplica', st, aplica, ini, fin, dias, sla, cumple });
    }));
    return out;
  }
  const rng = (opts) => { const desde = opts.desde ? pd(opts.desde) : null, hasta = opts.hasta ? pd(opts.hasta) : null; return { desde, hasta, ts0: desde ? desde.getTime() : 0, ts1: hasta ? hasta.getTime() + 86399999 : Infinity }; };
  function indicadores(list, name, R, accionesCount) {
    const apl = list.filter(p => p.aplica);
    const cul = apl.filter(p => p.st === 'culminada'), curso = apl.filter(p => p.st === 'actual');
    const finP = cul.filter(p => p.fin && pd(p.fin).getTime() >= R.ts0 && pd(p.fin).getTime() <= R.ts1);
    const fines = cul.filter(p => p.fin).map(p => pd(p.fin).getTime());
    const d0 = R.desde || (fines.length ? new Date(Math.min(...fines)) : today()), d1 = R.hasta || today();
    const hab = Math.max(1, bdays(d0, d1));
    const med = cul.filter(p => p.dias != null && p.sla != null);
    const avg = med.length ? med.reduce((x, p) => x + p.dias, 0) / med.length : null;
    const slaAvg = med.length ? med.reduce((x, p) => x + p.sla, 0) / med.length : null;
    const dentro = med.filter(p => p.dias <= p.sla).length;
    const venc = curso.filter(p => p.cumple === 'Vencido').length;
    const r1 = (v) => v == null ? '' : Math.round(v * 10) / 10;
    const PR = prodDe(apl.filter(p => p.st !== 'porllegar').map(p => ({ cerrado: p.st === 'culminada', dias: p.dias, meta: p.sla, vencido: p.cumple === 'Vencido' })));
    return { name, asignados: apl.length - apl.filter(p => p.st === 'porllegar').length, cul: cul.length, curso: curso.length,
      eficacia: PR.eficacia ?? '', eficiencia: PR.eficiencia ?? '', productividad: PR.productividad ?? '',
      culP: finP.length, hab, prod: r1(finP.length / hab), acc: accionesCount, accHab: r1(accionesCount / hab),
      medibles: med.length, avg: r1(avg), sla: r1(slaAvg), dentro: med.length ? r1(dentro / med.length * 100) : '', venc, idx: avg ? r1(slaAvg / avg) : '' };
  }
    function exportModal() {
    modal({ title: 'Descargar Excel de procesos e indicadores', ok: 'Descargar Excel', body: `<p class="muted" style="margin-top:0">Incluye una fila por expediente y etapa (para medir <b>productividad, eficiencia y eficacia</b>), indicadores por colaborador y por etapa, culminados por mes, la actividad registrada y las definiciones de cada indicador.</p>
      <div class="form"><div class="row2"><label>Desde (opcional)<input type="date" id="x-d"></label><label>Hasta (opcional)<input type="date" id="x-h"></label></div>
      <label>Proyecto<select id="x-p"><option value="">Todos los proyectos</option>${uniq(o => o.proyecto).map(p => `<option ${ui.proy === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
      <p class="small muted" style="margin:0">El período se usa para productividad (culminados y acciones por día hábil). Vacío = todo el historial.</p></div>`,
      onOk: (dlg) => { const prev = ui.proy; ui.proy = dlg.querySelector('#x-p').value; try { exportExcel({ desde: dlg.querySelector('#x-d').value, hasta: dlg.querySelector('#x-h').value }); } finally { ui.proy = prev; } } });
  }
  function exportExcel(opts) {
    opts = opts || {};
    if (typeof XLSX === 'undefined') return toast('No se cargó la librería de Excel.');
    const R = rng(opts), wb = XLSX.utils.book_new();
    const add = (name, data, o) => { const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ 'Sin datos': '' }], o || {}); ws['!cols'] = Object.keys(data[0] || { x: 1 }).map(k => ({ wch: Math.min(40, Math.max(10, k.length + 2)) })); XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31)); };
    const fv = (f, v) => v == null ? '' : f.t === 'date' ? fdate(v) : v;
    const dt = (s) => s ? pd(s) : '';
    const P = procesosRows();
    const inP = (ts) => ts >= R.ts0 && ts <= R.ts1;
    const accCount = (n) => S.log.filter(l => l.usuario === n && inP(l.ts)).length + S.seguimientos.filter(s => s.usuario === n && inP(s.ts)).length;

    // Indicadores por colaborador
    const rowsInd = [], porUser = [];
    STAGES.forEach(s => {
      const names = [...new Set([...S.users.filter(u => u.stage === s.key).map(u => u.name), ...P.filter(p => p.k === s.key && p.owner === 'Sin asignar' && p.aplica && p.st !== 'porllegar').map(p => p.owner)])];
      names.forEach(n => { const u = user(n); const x = indicadores(P.filter(p => p.k === s.key && p.owner === n), n, R, accCount(n)); rowsInd.push({ s, u, x }); });
    });
    const fmtInd = (x) => ({ 'Expedientes asignados (culminados + en curso)': x.asignados, 'Culminados': x.cul, 'En curso': x.curso, 'EFICACIA % (cerrados ÷ cerrados + vencidos)': x.eficacia, 'EFICIENCIA % (plazo ÷ días reales)': x.eficiencia, 'PRODUCTIVIDAD % (eficacia × eficiencia)': x.productividad,
      'Culminados en el período': x.culP, 'Días hábiles del período': x.hab, 'RENDIMIENTO (culminados por día hábil)': x.prod, 'Acciones registradas en el CRM (período)': x.acc, 'Acciones por día hábil': x.accHab,
      'Procesos medibles (con fechas)': x.medibles, 'Días promedio de atención': x.avg, 'Plazo objetivo promedio (días)': x.sla, 'Dentro de plazo %': x.dentro, 'En curso fuera de plazo': x.venc, 'Índice plazo ÷ días promedio': x.idx });
    add('Indicadores por colaborador', rowsInd.map(({ s, u, x }) => ({ Colaborador: x.name, Rol: u ? u.rol : '', Etapa: s.name, ...fmtInd(x) })));
    add('Indicadores por etapa', STAGES.map(s => { const x = indicadores(P.filter(p => p.k === s.key), s.name, R, 0); const f = fmtInd(x); delete f['Acciones registradas en el CRM (período)']; delete f['Acciones por día hábil']; return { Etapa: s.name, ...f }; }));

    // Culminados por mes y colaborador
    const meses = [...new Set(P.filter(p => p.fin).map(p => p.fin.slice(0, 7)))].sort();
    add('Culminados por mes', rowsInd.map(({ s, x }) => { const r = { Colaborador: x.name, Etapa: s.name }; meses.forEach(m => r[m] = P.filter(p => p.k === s.key && p.owner === x.name && p.fin && p.fin.slice(0, 7) === m).length); r.Total = meses.reduce((t, m) => t + r[m], 0); return r; }));

    // Procesos (1 fila = 1 expediente × etapa) — base para tablas dinámicas
    add('Procesos', P.map(p => ({ ID: p.o.id, Cliente: p.o.cliente, Proyecto: p.o.proyecto, Unidad: p.o.unidad, Etapa: p.stage.name, 'N° etapa': p.stage.n, Responsable: p.owner, 'Estado de la etapa': p.estado,
      'Fecha inicio': dt(p.ini), 'Fecha fin': dt(p.fin), 'Mes de culminación': p.fin ? p.fin.slice(0, 7) : '', 'Días': p.dias ?? '', 'Plazo objetivo (días)': p.sla ?? '', 'Cumple plazo': p.cumple, 'Alerta del expediente': p.d.alerta, 'Etapa actual del expediente': p.d.etapa === 'cerrado' ? 'Cerrado' : STAGE[p.d.etapa].name })), { cellDates: true, dateNF: 'dd/mm/yyyy' });

    // Acciones por colaborador
    const its = (n) => activityOf(n).filter(a => inP(a.ts));
    add('Acciones por colaborador', S.users.map(u => { const l = its(u.name); return { Colaborador: u.name, Rol: u.rol, Etapa: u.stage === JEFATURA ? 'Jefatura' : STAGE[u.stage].name, 'Cambios de datos': l.filter(a => a.tipo === 'Cambio').length, 'Seguimientos': l.filter(a => a.tipo !== 'Cambio').length, 'Total acciones': l.length, 'Expedientes trabajados': new Set(l.map(a => a.op)).size, 'Compromisos pendientes': S.seguimientos.filter(s => s.usuario === u.name && !s.resuelto).length }; }));
    add('Detalle de actividad', activityOf().filter(a => inP(a.ts)).map(a => { const o = getOp(a.op) || {}; return { Fecha: new Date(a.ts).toLocaleString('es-PE'), Colaborador: a.usuario, ID: a.op, Cliente: o.cliente || '', Etapa: STAGE[a.etapa] ? STAGE[a.etapa].name : 'General', Tipo: a.tipo, Detalle: a.txt }; }));

    // Clientes y una hoja por etapa (datos operativos)
    add('Clientes', rows().map(({ o, d }) => ({ ID: o.id, Cliente: o.cliente, DNI: o.dni, Proyecto: o.proyecto, Unidad: o.unidad, Vendedor: o.vendedor, Banco: o.banco, Precio: o.precio, 'Etapa actual': d.etapa === 'cerrado' ? 'Cerrado' : STAGE[d.etapa].name, Responsable: d.responsable, Alerta: d.alerta, 'Siguiente paso': d.siguiente, 'Cuello de botella': d.cuello, 'Días en proceso': d.diasTotal, Observaciones: o.observaciones })));
    STAGES.forEach(s => add(`Datos ${s.n}-${s.name}`.replace('ó', 'o'), rows().map(({ o, d }) => { const r = { ID: o.id, Cliente: o.cliente, Proyecto: o.proyecto, Unidad: o.unidad, 'Estado en la etapa': ESTADO[d.state[s.key]], Responsable: d.owner[s.key], 'Avance %': d.progress[s.key] }; [...FIELDS[s.key], ...Object.keys(CRM.EV_TABS).filter(tk => CRM.EV_TABS[tk].stage === s.key).flatMap(tk => FIELDS[tk])].forEach(f => r[f.l] = fv(f, o[f.k])); return r; })));

    // Definiciones
    const per = (opts.desde || opts.hasta) ? `${opts.desde ? fdate(opts.desde) : 'inicio'} a ${opts.hasta ? fdate(opts.hasta) : fdate(iso(today()))}` : 'todo el historial';
    add('Definiciones', [
      { Indicador: 'Período analizado', Definición: per, 'Cómo leerlo': 'Afecta a productividad y a las acciones registradas.' },
      ...PROD_DEF.map(d => ({ Indicador: d.k.toUpperCase(), Definición: `${d.q} ${d.f}.`, 'Cómo leerlo': `Ejemplo: ${d.ej}. Meta: ${d.meta ? S.params[d.meta] : metaProd()} %. Verde = cumple la meta; amarillo = 75 % de la meta o más; rojo = menos.` })),
      { Indicador: 'RENDIMIENTO', Definición: 'Procesos culminados dentro del período ÷ días hábiles (lun–vie) del período. También se muestran las acciones registradas por día hábil.', 'Cómo leerlo': 'Volumen de trabajo. Mayor es mejor. Compara colaboradores de una misma etapa.' },
      ...PROD_REF.map(([a, b]) => ({ Indicador: 'Referencia', Definición: a, 'Cómo leerlo': b })),
      { Indicador: 'Días de un proceso', Definición: 'Fecha fin − fecha inicio de la etapa. Si sigue en curso: hoy − fecha inicio. Inicio: Cobranzas = inicio de cobranza; Contratos = fecha de validación; Finanzas = solicitud de carta fianza (o desembolso si es minuta); Formalización = inicio de formalización o ingreso a notaría.', 'Cómo leerlo': 'Fin: culminación de cobranza; firmas completas; emisión de carta fianza o firma de minuta; independización.' },
      { Indicador: 'Plazos objetivo', Definición: `Cobranzas y Contratos ${S.params.plazo} d · Carta fianza ${S.params.slaCF} d · Minuta de levantamiento ${S.params.slaMin} d · Formalización ${S.params.slaNot} d (SLA notarial aplicado a la etapa).`, 'Cómo leerlo': 'Se cambian en Configuración.' },
      { Indicador: 'Alcance', Definición: 'Los indicadores solo usan expedientes con fechas registradas. Las acciones registradas empiezan a contarse desde que el equipo trabaja en el CRM.', 'Cómo leerlo': 'La hoja "Procesos" permite armar tablas dinámicas propias.' }]);
    XLSX.writeFile(wb, `CRM_Procesos_Indicadores_${iso(today())}.xlsx`, { cellDates: true }); toast('Excel generado');
  }
  // respaldo completo: un archivo para restaurar el CRM (.json) y un Excel que se abre en cualquier computadora
  const inicioQuincena = () => { const t = today(); return iso(new Date(t.getFullYear(), t.getMonth(), t.getDate() >= 16 ? 16 : 1)); };
  const respaldoPendiente = () => { const u = S.params.ultimoRespaldo || {}; return !u.fecha || u.fecha < inicioQuincena(); };
  function respaldoArmar() {
    const f = iso(today()), info = { generado: new Date().toISOString(), por: S.actor || '', nota: 'Respaldo completo del CRM de Contratos y Cobranzas' };
    const json = JSON.stringify({ ...snapshot(), devoluciones: DV, cargos: CG, respaldo: info });
    const wb = XLSX.utils.book_new(), add = (n, d) => { const ws = XLSX.utils.json_to_sheet(d.length ? d : [{ 'Sin datos': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' }); if (d.length) ws['!autofilter'] = { ref: ws['!ref'] }; XLSX.utils.book_append_sheet(wb, ws, n.slice(0, 31)); };
    const campos = Object.values(FIELDS).flat(), val = (v) => v == null ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 30000) : v;
    add('Léame', [{ Dato: 'Generado', Valor: new Date().toLocaleString('es-PE') }, { Dato: 'Por', Valor: S.actor || '' }, { Dato: 'Clientes', Valor: S.ops.length }, { Dato: 'Devoluciones', Valor: DV.length }, { Dato: 'Actas y cargos', Valor: CG.length },
      { Dato: 'Para restaurar', Valor: 'El archivo .json del mismo día se carga en Configurar → Restaurar desde respaldo. Este Excel se abre en cualquier computadora aunque el CRM no esté disponible.' }]);
    add('Clientes', S.ops.map(o => { const x = { ID: o.id }; campos.forEach(c => { x[c.l] = val(o[c.k]); }); return x; }));
    add('Seguimientos', S.seguimientos.map(x => ({ Fecha: x.ts ? new Date(x.ts).toLocaleString('es-PE') : '', Cliente: (getOp(x.opId) || {}).cliente || x.opId, Tipo: x.tipo || '', Detalle: x.nota || '', 'Próxima acción': x.proxima || '', Compromiso: x.fCompromiso || '', Usuario: x.usuario || '' })));
    try { const dw = dvExcel(DV, false); XLSX.utils.book_append_sheet(wb, dw.Sheets[dw.SheetNames[0]], 'Devoluciones'); } catch (e) { }
    add('Actas y cargos', CG.map(c => { const x = {}; Object.entries(c).forEach(([k, v]) => { if (typeof v !== 'object' && !String(v).startsWith('data:')) x[k] = v; }); return x; }));
    add('Equipo', S.users.map(u => ({ Nombre: u.name, Rol: u.rol || '', Etapa: STAGE[u.stage] ? STAGE[u.stage].name : 'Jefatura', Correo: u.email || '', Administrador: u.admin ? 'Sí' : '' })));
    return { f, json, wb, xlsx: () => XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) };
  }
  function respaldoCompleto() {
    if (typeof XLSX === 'undefined') return toast('No se cargó la librería de Excel.');
    const R = respaldoArmar();
    download(`Respaldo_CRM_${R.f}.json`, R.json, 'application/json');
    XLSX.writeFile(R.wb, `Respaldo_CRM_${R.f}.xlsx`, { cellDates: true });
    S.params.ultimoRespaldo = { fecha: R.f, por: S.actor || '' }; commit(); render(true);
    toast('✓ Respaldo descargado: guarda los 2 archivos en tu computadora');
  }
  /* ---- Guardar el respaldo en Google Drive (cuenta del área) con el permiso de Google, sin servidores ---- */
  const DRIVE_CARPETA = 'Respaldo CRM Contratos y Cobranzas';
  function driveConfigurar() {
    modal({ title: 'Configurar "Guardar en Google Drive"', ok: 'Entendido', cancel: '', wide: true, body: `<p style="margin-top:0">Se hace <b>una sola vez</b>, gratis, con la cuenta <b>contratosycobranzas.mg@gmail.com</b>:</p>
      <ol class="small" style="line-height:1.6;padding-left:18px">
        <li>Entra a <b>console.cloud.google.com</b> y elige el proyecto <b>crm-mg-4faf9</b> (es el mismo de Firebase).</li>
        <li><b>APIs y servicios → Biblioteca</b>: busca <b>Google Drive API</b> y pulsa <b>Habilitar</b>.</li>
        <li><b>APIs y servicios → Pantalla de consentimiento de OAuth</b>: tipo <b>Externo</b>, nombre "CRM Contratos y Cobranzas", tu correo de soporte, y en <b>Usuarios de prueba</b> agrega los correos que usarán el botón.</li>
        <li><b>APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth</b>: tipo <b>Aplicación web</b>. En <b>Orígenes autorizados de JavaScript</b> agrega <code>https://mg-contratosycobranzas.github.io</code>.</li>
        <li>Copia el <b>ID de cliente</b> (termina en <code>.apps.googleusercontent.com</code>) y envíaselo a Claude para activarlo en el CRM. No es una clave secreta.</li></ol>
      <p class="small muted">Mientras tanto, usa <b>Descargar respaldo</b> y súbelo a Drive a mano. Además está el respaldo automático diario (Google Apps Script), que no necesita este paso.</p>` });
  }
  const cargarScript = (src) => new Promise((ok, ko) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = () => ko(new Error('no hay conexión con Google')); document.head.appendChild(x); });
  async function respaldoDrive() {
    if (!window.DRIVE_CLIENT_ID) return driveConfigurar();
    if (!navigator.onLine) return toast('Sin internet: guardar en Drive necesita conexión. Usa "Descargar respaldo".');
    if (typeof XLSX === 'undefined') return toast('No se cargó la librería de Excel.');
    try {
      await cargarScript('https://accounts.google.com/gsi/client');
      const token = await new Promise((ok, ko) => window.google.accounts.oauth2.initTokenClient({ client_id: window.DRIVE_CLIENT_ID, scope: 'https://www.googleapis.com/auth/drive.file',
        callback: (r) => r && r.access_token ? ok(r.access_token) : ko(new Error(r && r.error || 'permiso no concedido')), error_callback: (e) => ko(new Error(e && e.type === 'popup_closed' ? 'se cerró la ventana de Google' : 'Google no dio el permiso')) }).requestAccessToken());
      toast('Subiendo el respaldo a Google Drive…');
      const H = { Authorization: 'Bearer ' + token }, q = encodeURIComponent(`name='${DRIVE_CARPETA}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      const lista = await (await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`, { headers: H })).json();
      let carpeta = lista.files && lista.files[0] && lista.files[0].id;
      if (!carpeta) carpeta = (await (await fetch('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: DRIVE_CARPETA, mimeType: 'application/vnd.google-apps.folder' }) })).json()).id;
      if (!carpeta) throw new Error('no se pudo crear la carpeta en Drive');
      const R = respaldoArmar(), sube = async (name, mime, data) => { const b = 'crm' + Date.now();
        const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [carpeta] })}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`, data, `\r\n--${b}--`]);
        const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { ...H, 'Content-Type': 'multipart/related; boundary=' + b }, body });
        if (!r.ok) throw new Error('Drive respondió ' + r.status); };
      await sube(`Respaldo_CRM_${R.f}.json`, 'application/json', R.json);
      await sube(`Respaldo_CRM_${R.f}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', new Uint8Array(R.xlsx()));
      S.params.ultimoRespaldo = { fecha: R.f, por: S.actor || '', drive: true }; commit(); render(true);
      toast(`✓ Respaldo guardado en Google Drive, carpeta "${DRIVE_CARPETA}"`);
    } catch (e) { toast('No se pudo guardar en Drive: ' + e.message + '. Usa "Descargar respaldo".'); }
  }
  /* ---- Restaurar desde un respaldo (.json descargado o el del respaldo automático de Drive) ---- */
  async function restaurarRespaldo(file) {
    let j; try { j = JSON.parse(await file.text()); } catch (e) { return toast('El archivo no es un respaldo válido (.json)'); }
    const L = (k) => (Array.isArray(j[k]) ? j[k] : []).map(x => ({ ...x, id: x.id || x._id })).filter(x => x.id).map(x => { delete x._id; return x; });
    const C = { ops: L('ops'), seguimientos: L('seguimientos'), log: L('log'), devoluciones: L('devoluciones'), cargos: L('cargos') };
    if (!C.ops.length) return toast('El archivo no tiene clientes: no parece un respaldo del CRM');
    const fecha = (j.respaldo && j.respaldo.generado) || j.generado || j.version || '';
    modal({ title: 'Restaurar desde respaldo', ok: 'Restaurar', wide: true, body: `<p style="margin-top:0">Respaldo del <b>${fecha ? new Date(fecha).toLocaleString('es-PE') : 'fecha desconocida'}</b>:</p>
      <ul class="small">${[['ops', 'clientes'], ['seguimientos', 'seguimientos'], ['log', 'cambios del historial'], ['devoluciones', 'devoluciones'], ['cargos', 'actas y cargos']].map(([k, l]) => `<li><label><input type="checkbox" data-rk="${k}" ${C[k].length && !(k === 'log' && CL.enabled) ? 'checked' : 'disabled'}> ${C[k].length} ${l}${k === 'log' && CL.enabled ? ' <span class="muted">(el historial está protegido: no se reescribe, queda guardado en el archivo)</span>' : ''}</label></li>`).join('')}</ul>
      <div class="ev-falta">Se vuelven a escribir los registros del respaldo: lo que falte o se haya dañado regresa como estaba ese día. <b>No se borra</b> lo registrado después del respaldo, pero si un registro cambió después, vuelve a su versión del respaldo.</div>`,
      onOk: (dlg) => { const sel = [...dlg.querySelectorAll('[data-rk]:checked')].map(x => x.dataset.rk); setTimeout(async () => {
        try { toast('Restaurando…');
          for (const k of sel) {
            if (CL.enabled) await CL.batchSet(k, C[k]);
            else if (k === 'ops') { const m = new Map(S.ops.map(o => [o.id, o])); C.ops.forEach(o => m.set(o.id, CRM.normalize(o))); S.ops = [...m.values()]; }
            else if (k === 'seguimientos' || k === 'log') { const m = new Map(S[k].map(x => [x.id, x])); C[k].forEach(x => m.set(x.id, x)); S[k] = [...m.values()]; }
            else if (k === 'devoluciones') { const m = new Map(DV.map(x => [x.id, x])); C[k].forEach(x => m.set(x.id, x)); DV = [...m.values()]; dvLocal(true); }
            else if (k === 'cargos') { const m = new Map(CG.map(x => [x.id, x])); C[k].forEach(x => m.set(x.id, x)); CG = [...m.values()]; cgLocal(true); }
          }
          S.log.push({ ts: Date.now(), usuario: S.actor, opId: '—', etapa: 'gen', campo: 'restauracion', antes: '', despues: 'Restaurado desde respaldo ' + (fecha || '') + ': ' + sel.join(', ') });
          commit(); render(); toast('✓ Respaldo restaurado');
        } catch (e) { toast('No se pudo restaurar: ' + (e.code || e.message)); }
      }, 50); } });
  }
  const respaldoAviso = () => !isJefe() || !respaldoPendiente() ? '' : `<div class="dv-aviso"><span><b>Respaldo de la quincena pendiente.</b> Descarga el respaldo completo del CRM (clientes, seguimientos, devoluciones y actas) y guárdalo en tu computadora o en Google Drive. ${(S.params.ultimoRespaldo || {}).fecha ? `Último: ${fdate(S.params.ultimoRespaldo.fecha)} por ${esc(S.params.ultimoRespaldo.por || '')}.` : 'Aún no se ha hecho ninguno.'}</span><span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm pri" data-act="respaldo-completo">Descargar respaldo</button><button class="btn sm" data-act="respaldo-drive">Guardar en Drive</button></span></div>`;
  const snapshot = () => ({ version: new Date().toISOString(), ops: S.ops, seguimientos: S.seguimientos, log: S.log, params: S.params, users: S.users, perms: S.perms, adminPin: S.adminPin });
  async function doImport(file) {
    try {
      if (CL.enabled && /\.json$/i.test(file.name)) return toast('En modo nube importa el Excel original (SEGUIMIENTOS.xlsx).');
      if (/\.json$/i.test(file.name)) {
        const j = JSON.parse(await file.text()); if (!j.ops) throw new Error('El archivo no tiene el formato de respaldo del CRM.');
        if (!await ask(`Se reemplazarán los datos actuales por el respaldo (${j.ops.length} expedientes). ¿Continuar?`)) return;
        S = { ...seedState(), ...j, seedVersion: S.seedVersion, actor: S.actor }; S.ops.forEach(CRM.normalize);
      } else {
        const ops = CRM.importWorkbook(XLSX, await file.arrayBuffer());
        if (!ops.length) throw new Error('No se encontraron expedientes en BASE_MAESTRA.');
        if (!await ask(`Se importarán ${ops.length} expedientes del Excel y reemplazarán los actuales (los seguimientos registrados se conservan). ¿Continuar?`)) return;
        S.ops = ops;
      }
      ensureUsers(); commit(); if (CL.enabled) CL.batchSet('ops', S.ops); toast('Datos importados'); render();
    } catch (e) { toast('No se pudo importar: ' + e.message); console.error(e); }
  }

  /* ================= eventos ================= */
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act;
    if (ACT_PERM[a] && !can(ACT_PERM[a])) return toast(NOPERM);
    if (el.hasAttribute('data-close') && $('#dlg').open) $('#dlg').close();
    if (a === 'logout') return CL.signOut();
    if (a === 'seed') return seedCloud();
    if (a === 'login-reset') { const e = ($('#lg-e') || {}).value; if (!e) return toast('Escribe tu correo arriba y vuelve a tocar'); return CL.reset(e.trim()).then(() => toast('Te enviamos un correo para crear o cambiar tu contraseña')).catch(x => toast(AUTH_ERR[x.code] || x.message)); }
    if (a === 'fab') return fabMenu();
    if (a === 'fab-seg') return clientPicker();
    if (a === 'bf-pausar') { const o = getOp(el.dataset.op); if (o) bfDialogo(o, false); return; }
    if (a === 'bf-editar') { const o = getOp(el.dataset.op); if (o) bfDialogo(o, true); return; }
    if (a === 'bf-reabrir') { const o = getOp(el.dataset.op); if (o) bfReabrir(o); return; }
    if (a === 'acta-elegir') return clientPicker('acta-pick', '¿Acta de entrega de qué cliente?');
    if (a === 'acta-pick') { const o = getOp(el.dataset.op); if (o) { if (!can('a_edit')) return toast(NOPERM); openActa(o); } return; }
    if (a === 'cargo-op') { const o = getOp(el.dataset.op); if (!o) return; cgValCerrar(); ui.cg = cgNuevo(); cgAgregarOp(o); location.hash = '#/cargos'; return; }
    if (a === 'cg-tipo') { const c = cgDraft(); c.tipo = el.dataset.k; c.dest = ''; c.abogado = ''; const o = c.items[0] && getOp(c.items[0].opId); if (o) cgDestDe(o, c); return render(true); }
    if (a === 'cg-fmt') { cgDraft().formato = +el.dataset.k; return render(true); }
    if (a === 'cg-item-add') { cgDraft().items.push({ proyecto: '', unidad: '', propietario: '' }); return render(true); }
    if (a === 'cg-item-del') { cgDraft().items.splice(+el.dataset.i, 1); return render(true); }
    if (a === 'cg-doc-add') { cgDraft().docs.push({ n: '1', t: el.dataset.t || '' }); render(true); if (!el.dataset.t) { const L = document.querySelectorAll('[data-cgd][data-k="t"]'); if (L.length) L[L.length - 1].focus(); } return; }
    if (a === 'cg-doc-del') { cgDraft().docs.splice(+el.dataset.i, 1); return render(true); }
    if (a === 'cg-mismo') { const c = cgDraft(), x = c.items[0], o = x && getOp(x.opId); if (x) c.rec = { nombre: x.propietario, dni: (o && o.dni) || '', rel: 'Propietario' }; return render(true); }
    if (a === 'cg-val') return cgValAbrir(el.dataset.k);
    if (a === 'cg-val-cerrar') { cgValCerrar(); return render(true); }
    if (a === 'cg-validar') return cgValidar();
    if (a === 'cg-limpiar') { if (await ask('¿Borrar los datos del cargo que estás armando?', 'Limpiar')) { cgValCerrar(); ui.cg = null; render(true); } return; }
    if (a === 'cg-emitir') return cgEmitir();
    if (a === 'cg-firmado') return cgFirmado(el.dataset.id);
    if (a === 'cg-foto') { const x = CG.find(y => y.id === el.dataset.id); if (x && x.firmado && x.firmado.foto) modal({ title: 'Cargo firmado · ' + x.codigo, ok: 'Cerrar', cancel: '', wide: true, body: '<img src="' + x.firmado.foto + '" alt="Cargo firmado" style="max-width:100%;border-radius:8px">' }); return; }
    if (a === 'cg-reimprimir') { const x = CG.find(y => y.id === el.dataset.id); if (x) { try { CARGO.imprimir(x, { por: x.por, fecha: fdate(iso(new Date(x.ts))) }); } catch (e) { toast(e.message); } } return; }
    if (a === 'pick-client') return location.hash = '#/cliente/' + el.dataset.op;
    if (a === 'step') return stepTap(el.dataset.op, el.dataset.s, +el.dataset.i);
    if (a === 'quickseg') return quickSeg(el.dataset.op, el.dataset.t);
    if (a === 'autoassign') return autoAssign();
    if (a === 'perm-user') { ui.permU = el.dataset.u; return render(true); }
    if (a === 'perm-etapas') { // atajo: solo su propia etapa, o todas
      const u = ui.permU, st = (user(u) || {}).stage, solo = el.dataset.val === 'propia';
      S.perms[u] = S.perms[u] || {}; STAGES.forEach(s => { S.perms[u]['e_' + s.key] = !solo || s.key === st; });
      S.log.push({ ts: Date.now(), usuario: S.actor, opId: '—', etapa: 'gen', campo: 'permiso', antes: u, despues: solo ? 'Ve solo su etapa' : 'Ve todas las etapas' }); save(); toast('Etapas actualizadas'); return render(true);
    }
    if (a === 'perm-tpl') { const u = ui.permU, v = el.dataset.val; PERMS.filter(p => p.g !== 'e').forEach(p => { S.perms[u] = S.perms[u] || {}; /* las plantillas no tocan las etapas visibles */ S.perms[u][p.k] = v === 'all' ? true : v === 'ops' ? !PERM_OFF.has(p.k) : (p.g === 'v' && !PERM_OFF.has(p.k)); }); S.log.push({ ts: Date.now(), usuario: S.actor, opId: '—', etapa: 'gen', campo: 'permiso', antes: u, despues: 'Plantilla: ' + el.textContent.trim() }); save(); toast('Permisos aplicados'); return render(true); }
    if (a === 'perm-back') { ui.previewReal = null; S.actor = actorOf(); toast('Volviste a tu usuario'); location.hash = '#/config'; return render(); }
    if (a === 'perm-try') { if (CL.enabled) ui.previewReal = S.actor; S.actor = ui.permU; if (!CL.enabled) save(); toast('Ahora ves el CRM como ' + S.actor); location.hash = '#/resumen'; return render(); }
    if (a === 'pin-set') return setPin();
    if (a === 'pin-clear') { if (await ask('¿Quitar el PIN de administrador?')) { S.adminPin = ''; save(); toast('PIN quitado'); render(true); } return; }
    if (a === 'nav-toggle') return $('.side').classList.toggle('open');
    if (a === 'evolta') { ui.evOp = el.dataset.op || ''; return $('#evfile').click(); }
    if (a === 'op-del') return deleteOp(el.dataset.op);
    if (a === 'ing-ok') return ingresoOk(getOp(el.dataset.op));
    if (a === 'ing-obs') return ingresoObs(getOp(el.dataset.op));
    if (a === 'ing-reenviar') return ingresoReenviar(getOp(el.dataset.op));
    if (a === 'evtab') return openTab(getOp(el.dataset.op), el.dataset.tab);
    if (a === 'seguir') return marcaActividad(true);
    if (a === 'acta') return openActa(getOp(el.dataset.op));
    if (a === 'sticker') return sticker(el.dataset.op, el.dataset.s);
    if (a === 'export-ops') return exportOps();
    if (a === 'export-cobro') return exportCobro();
    if (a === 'carga-excel') return cargaExcel();
    if (a === 'ops-limpiar') { const F = opsFilter(); ['q', 'emp', 'proy', 'banco', 'etapa', 'mesIng', 'mes', 'vend', 'jefe', 'ejec', 'abog', 'firma'].forEach(k => { F[k] = ''; }); F.page = 1; return render(true); }
    if (a === 'tp-excel') return tpExcel();
    if (a === 'avisos') return avisosPanel();
    if (a === 'ayuda-datos') return ayudaDatos();
    if (a === 'dato-nf') { e.preventDefault(); return datoNoEncontrado(el.dataset.op, el.dataset.k); }
    if (a === 'nf-quitar') { setInfo(el.dataset.op, el.dataset.k, null); refreshFicha(el.dataset.op); return toast('Marca quitada'); }
    if (a === 'completar') return irAlDato(el.dataset.op, el.dataset.k);
    if (a === 'guardar-ficha') return guardarFicha(el.dataset.op);
    if (a === 'importar-excel') return importarExcel();
    if (a === 'rs-nueva') { const op = getOp(el.dataset.op); return op && rsNueva(op); }
    if (a === 'rs-estado' || a === 'rs-word') { const op = getOp(el.dataset.op), r = op && rsLista(op).find(x => x.id === el.dataset.id); if (!r) return; return a === 'rs-word' ? rsWord(op, r) : rsEstadoModal(op, r); }
    if (a === 'rs-excel') return rsExcel();
    if (a === 'rs-buscar') return rsBuscar();
    if (a === 'proy-unir') return unirProyectos();
    if (a === 'ingresos-excel') return ingresosExcel();
    if (a === 'evbtn-info') { e.preventDefault(); return toast('No lo toques aquí: arrástralo a la barra de favoritos y úsalo desde Evolta'); }
    if (a === 'evolta-sync') return evoltaSync();
    if (a === 'tp-pdf') return tpInforme();
    if (a === 'tp-resumen') return tpResumen();
    if (a === 'campos-excel') return camposExcel();
    if (a === 'cobrar-excel') return cobrarExcel();
    if (a === 'lab-excel') return laboresExcel();
    if (a === 'lab-pdf') return laboresPdf();
    if (a === 'lab-u') { e.preventDefault(); flt('labores', {}).u = el.dataset.u; return render(true); }
    if (a === 'lab-dia') { const F = flt('labores', { dia: '', u: S.actor }), d = +el.dataset.d; if (!d) F.dia = ''; else { const x = pd(F.dia || iso(today())); x.setDate(x.getDate() + d); F.dia = iso(x); } return render(true); }
    if (a === 'tp-limpiar') { ui.tp = null; return render(true); }
    if (a === 'export-cf') return exportCf();
    if (a === 'export-ins') return exportIns();
    if (a === 'ins-page') { insFilter().page = +el.dataset.p; return refresh('rg-ins'); }
    if (a === 'ins-grp') { const F = insFilter(); F.grp = F.grp === el.dataset.k ? '' : el.dataset.k; F.page = 1; return refresh('rg-ins'); }
    if (a === 'cf-renovar') return cfRenovar(getOp(el.dataset.op));
    if (a === 'fz-abrir') return fzBuscar();
    if (a === 'fz-op') return fzAbrir(getOp(el.dataset.op), el.dataset.t || 'renov');
    if (a === 'cf-devolver') return cfDevolver(getOp(el.dataset.op));
    if (a === 'cf-page') { cfFilter().page = +el.dataset.p; return refresh('rg-cf'); }
    if (a === 'cf-est') { const F = cfFilter(); F.est = F.est === el.dataset.k ? '' : el.dataset.k; F.page = 1; const s = $('[data-f=cartas][data-k=est]'); if (s) s.value = F.est; return refresh('rg-cf'); }
    if (a === 'proy-mes') { const F = opsFilter(); F.mes = el.dataset.mes; F.page = 1; const s = $('[data-f=operaciones][data-k=mes]'); if (s) s.value = F.mes; refresh('rg-ops'); const t = $('.ops-kpis'); if (t && el.dataset.mes) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (a === 'ops-page') { opsFilter().page = +el.dataset.p; refresh('rg-ops'); const t = $('.pager'); if (t) t.scrollIntoView({ block: 'start' }); return; }
    if (a === 'cierre-firmar') return cierreFirmar(getOp(el.dataset.op), el.dataset.s);
    if (a === 'cierre-vb') return cierreVB(getOp(el.dataset.op), el.dataset.s);
    if (a === 'cierre-obs') return cierreObs(getOp(el.dataset.op), el.dataset.s);
    if (a === 'carta-otra') { const op = getOp(el.dataset.op); if (!op) return; $('#dlg').close(); ui.minOp = op.id; ui.minNext = 'carta'; return $('#minfile').click(); }
    if (a === 'carta') { const op = getOp(el.dataset.op); if (!op) return; if (op.minuta) return openCarta(op); ui.minOp = op.id; ui.minNext = 'carta'; toast('Elige la minuta (PDF o Word)'); return $('#minfile').click(); }
    if (a === 'clausula') { const op = getOp(el.dataset.op); if (op && op.minuta) return openClausula(op); if (op && op.clausula && op.clausula.manual) return openClausula(op, true); ui.minOp = el.dataset.op; return $('#minfile').click(); }
    if (a === 'clausula-manual') { const op = getOp(el.dataset.op); if (op) return openClausula(op, true); }
    if (a === 'chip') { flt(el.dataset.v, {})[el.dataset.k] = el.dataset.val; return refresh(el.dataset.r); }
    if (a === 'sort') { const id = el.dataset.t, i = +el.dataset.i, s = ui.sort[id]; ui.sort[id] = s && s.i === i ? { i, dir: -s.dir } : { i, dir: 1 }; const rg = Object.keys(regions).find(r => id === r || id.startsWith(r + '-')) || id; return regions[rg] ? refresh(rg) : render(true); }
    if (a === 'tab') { ui.tab[el.dataset.t] = el.dataset.val; return render(true); }
    if (a === 'help') return location.hash = '#/ayuda';
    if (a === 'dv-guardar') return dvGuardarForm();
    if (a === 'dv-pdf') { const d = el.dataset.id ? DV.find(x => x.id === el.dataset.id) : ui.dv; if (d) DEVOLUCION.descargar({ ...d, codigo: d.codigo || 'BORRADOR' }, { por: fullName(S.actor) }).catch(e => toast(e.message)); return; }
    if (a === 'dv-evolta') { const f = $('#dv-evfile'); if (f) f.click(); return; }
    if (a === 'dv-ocr') return dvLeerCaptura();
    if (a === 'dv-quitar') { if (ui.dv) delete ui.dv[el.dataset.k]; return render(true); }
    if (a === 'dv-ver') { const src = (ui.dv || {})[el.dataset.k]; if (src) modal({ title: 'Captura', body: `<img src="${src}" alt="Captura" style="width:100%;border-radius:8px">`, ok: 'Cerrar', cancel: '', wide: true }); return; }
    if (a === 'dv-zip') return dvZipModal(el.dataset.mes);
    if (a === 'dv-excel') { dvExcel(dvRows(), true); return; }
    if (a === 'dv-del') { const d = ui.dv; if (d && await ask(`¿Eliminar la devolución ${d.codigo || ''} de ${d.cliente || ''}? No se puede deshacer.`, 'Eliminar')) { DV = DV.filter(x => x.id !== d.id); if (CL.enabled) CL.deleteDoc('devoluciones', d.id).catch(e => toast('No se pudo eliminar: ' + e.message)); else dvLocal(true); S.log.push({ ts: Date.now(), usuario: S.actor, opId: d.opId || '—', etapa: 'gen', campo: 'devolucion', antes: d.codigo || '', despues: 'Eliminada' }); save(); ui.dv = null; ui.dvId = null; toast('Devolución eliminada'); location.hash = '#/devoluciones'; } return; }
    if (a === 'bz-tipo') { bzForm.tipo = el.dataset.val; return render(true); }
    if (a === 'bz-enviar') return bzEnviar();
    if (a === 'bz-quitar') { bzForm.img = ''; return render(true); }
    if (a === 'bz-f') { ui.bzF = el.dataset.val; return render(true); }
    if (a === 'bz-resp') { const t = $('#bzr-' + el.dataset.id), it = BZ.find(x => x.id === el.dataset.id); bzActualizar(el.dataset.id, { resp: (t ? t.value : '').trim(), estado: it && it.estado === 'nuevo' ? 'evaluando' : (it ? it.estado : 'evaluando') }); toast('Respuesta guardada'); return render(true); }
    if (a === 'bz-ver') { const it = BZ.find(x => x.id === el.dataset.id); if (it) modal({ title: 'Captura de ' + esc(it.autor || ''), body: `<img src="${it.img}" alt="Captura" style="width:100%;border-radius:8px">`, ok: 'Cerrar', cancel: '', wide: true }); return; }
    if (a === 'bz-del') { if (await ask('¿Eliminar este mensaje del buzón? No se puede deshacer.', 'Eliminar')) { BZ = BZ.filter(x => x.id !== el.dataset.id); if (CL.enabled) CL.deleteDoc('buzon', el.dataset.id).catch(e => toast('No se pudo eliminar: ' + e.message)); else bzLocal(true); toast('Eliminado'); render(true); } return; }
    if (a === 'manual-print') { const w = window.open('', '_blank'); if (!w) return toast('Permite las ventanas emergentes para imprimir'); w.document.write('<!doctype html><meta charset="utf-8"><title>Manual del CRM · Contratos y Cobranzas</title><style>@page{margin:10mm}body{margin:0;background:#FFFDF8}</style>' + manualHtml(true)); w.document.close(); w.focus(); setTimeout(() => w.print(), 400); return; }
    if (a === 'welcome') return showWelcome();
    if (a === 'goto') return location.hash = el.dataset.href;
    if (a === 'gofilter') { ui.f[el.dataset.view] = { q: '', etapa: '', alerta: '', proy: '', banco: '', sin: '', [el.dataset.k]: el.dataset.val }; return location.hash = '#/' + el.dataset.view; }
    if (a === 'theme') return applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
    if (a === 'gostage') { const d = $('#sc-' + el.dataset.s); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } e.preventDefault(); return; }
    if (a === 'tlf') { ui.tl = el.dataset.val; return $('#tl') && ($('#tl').innerHTML = timelineHtml(getOp(el.dataset.op))); }
    if (a === 'tomar') { const st = STAGE[user(el.dataset.u).stage]; setField(el.dataset.op, st.ownerKey, el.dataset.u); toast('Expediente asignado a ' + el.dataset.u, () => { setField(el.dataset.op, st.ownerKey, ''); render(true); }); return render(true); }
    if (a === 'seg-done') { const s = S.seguimientos.find(x => x.id === el.dataset.id); if (s) { s.resuelto = true; if (CL.enabled) CL.updateDoc('seguimientos', s.id, { resuelto: true }); save(); toast('Seguimiento cumplido'); render(true); } return; }
    if (a === 'export-xlsx') return exportModal();
    if (a === 'respaldo-completo') return respaldoCompleto();
    if (a === 'respaldo-drive') return respaldoDrive();
    if (a === 'export-json') return download(`respaldo_crm_${iso(today())}.json`, JSON.stringify(snapshot(), null, 1), 'application/json');
    if (a === 'export-js') { download('operaciones.js', 'window.CRM_DATA = ' + JSON.stringify(snapshot()) + ';\n', 'text/javascript'); return toast('Sube este archivo a la carpeta data/ del repositorio'); }
    if (a === 'import') return $('#file').click();
    if (a === 'dismiss-banner') { S.seedVersion = window.CRM_DATA.version; save(); return renderTop(); }
    if (a === 'reset') { if (!await ask('Se reemplazarán todos los datos de este navegador por los del repositorio. Los cambios locales no exportados se perderán.', 'Sí, reemplazar')) return; const actor = S.actor; S = seedState(); S.actor = actor; ensureUsers(); commit(); toast('Datos del repositorio cargados'); return render(); }
    if (a === 'user-del') return removeUser(el.dataset.u);
    if (a === 'user-edit') return editUser(el.dataset.u);
    if (a === 'user-add') return addUser();
    if (a === 'newop') return modal({ title: 'Nuevo cliente', ok: 'Crear', body: `<p class="ev-falta" style="margin-top:0">¿Tienes el estado de cuenta de Evolta? <button type="button" class="btn sm" data-act="evolta" data-close>Cargar PDF</button> y los datos se llenan solos.</p><div class="form"><div class="row2"><label>Cliente<input id="n-cliente"></label><label>DNI<input id="n-dni"></label></div><div class="row2"><label>Proyecto<input id="n-proyecto" list="dl-proyecto" placeholder="Elige o escribe uno nuevo"></label><label>Unidad<input id="n-unidad"></label></div><div class="row2"><label>Empresa (razón social)<input id="n-empresa" list="dl-empresa" placeholder="Se completa sola según el proyecto"></label><span></span></div><div class="row2"><label>Vendedor<input id="n-vendedor" list="dl-vendedor" placeholder="Elige o escribe uno nuevo"></label><label>Banco<input id="n-banco" list="dl-banco" placeholder="Elige o escribe uno nuevo"></label></div><div class="row2"><label>Precio (S/)<input id="n-precio" type="number"></label><label>Monto a financiar (S/)<input id="n-monto" type="number"></label></div></div>`,
      onOk: (dlg) => { const v = (i) => dlg.querySelector('#n-' + i).value.trim(); if (!v('cliente')) { toast('Escribe el nombre del cliente'); return false; }
        // aviso de cliente duplicado: mismo DNI, mismo nombre o misma unidad del mismo proyecto
        const nrm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const dig = (x) => String(x || '').replace(/\D/g, '');
        const dni = dig(v('dni')), nom = nrm(v('cliente')), pro = nrm(v('proyecto')), uni = nrm(v('unidad'));
        const dups = S.ops.map(o => { const r = [];
          if (dni && dig(o.dni) === dni) r.push('mismo DNI');
          if (nom && nrm(o.cliente) === nom) r.push('mismo nombre');
          if (pro && uni && nrm(o.proyecto) === pro && nrm(o.unidad) === uni) r.push('misma unidad');
          return r.length ? { o, r } : null; }).filter(Boolean);
        const firma = dni + '|' + nom + '|' + pro + '|' + uni;
        if (dups.length && dlg._dupOk !== firma) {
          dlg._dupOk = firma; let box = dlg.querySelector('.dup-aviso');
          if (!box) { box = document.createElement('div'); box.className = 'ev-falta dup-aviso'; box.setAttribute('role', 'alert'); dlg.querySelector('.dlg-b').prepend(box); }
          box.innerHTML = `<b>Este cliente podría estar repetido:</b><ul style="margin:6px 0 6px 18px;padding:0">${dups.slice(0, 5).map(d => `<li><b>${esc(d.o.cliente)}</b> (${esc(d.o.id)})${d.o.dni ? ' · DNI ' + esc(d.o.dni) : ''}${d.o.proyecto ? ' · ' + esc(d.o.proyecto) : ''}${d.o.unidad ? ' – ' + esc(d.o.unidad) : ''} · <i>${d.r.join(', ')}</i> <button type="button" class="btn sm" data-act="goto" data-href="#/cliente/${esc(d.o.id)}" data-close>Ver</button></li>`).join('')}</ul>Si de verdad es otro cliente u otra compra, toca <b>Crear de todas formas</b>.`;
          dlg.querySelector('[data-m=ok]').textContent = 'Crear de todas formas'; box.scrollIntoView({ block: 'nearest' }); return false;
        }
        const max = Math.max(0, ...S.ops.map(o => +String(o.id).replace(/\D/g, '') || 0)); const op = { id: 'OP-' + String(max + 1).padStart(4, '0') + sufOff(), fechaInicio: iso(today()), cliente: v('cliente') };
        ['dni', 'proyecto', 'unidad', 'vendedor', 'banco'].forEach(k => v(k) && (op[k] = v(k)));
        if (v('empresa') && v('empresa') !== empEnProy(op.proyecto)) { if (op.proyecto && !empEnProy(op.proyecto)) setEmpresaProyecto(op.proyecto, v('empresa')); else op.empresa = v('empresa'); } // la primera vez queda como la empresa del proyecto
        if (v('precio')) op.precio = +v('precio'); if (v('monto')) op.montoBanco = +v('monto');
        if (op.precio != null) op.cob_porRecibir = Math.max(0, op.precio - (op.montoBanco || 0)); // la inicial empieza pendiente, no cobrada
        marcaIngreso(op); if (op.aprob) toast('Cliente creado. Queda pendiente del V°B° de la administración');
        S.ops.push(CRM.normalize(op)); S.log.push({ ts: Date.now(), usuario: S.actor, opId: op.id, etapa: 'gen', campo: 'cliente', antes: '', despues: op.cliente }); commit(); location.hash = '#/cliente/' + op.id; } });
  });
  // grupos del menú: se recuerda cuáles dejó abiertos cada persona; los menús "Más" se cierran al elegir o al tocar afuera
  document.addEventListener('click', (e) => {
    const sm = e.target.closest && e.target.closest('details.nav-g > summary');
    if (sm) { try { const v = JSON.parse(localStorage.getItem('crm-mg-nav') || '{}'); v[sm.parentElement.dataset.g] = !sm.parentElement.open; localStorage.setItem('crm-mg-nav', JSON.stringify(v)); } catch (x) { } }
    document.querySelectorAll('details.top-more[open], details.mas-acc[open]').forEach(d => { if (!d.contains(e.target) || (e.target.closest && e.target.closest('.menu button'))) d.open = false; });
  });
  const closeSide = () => { const s = $('.side'); if (s) s.classList.remove('open'); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSide(); });
  matchMedia('(max-width:820px)').addEventListener('change', closeSide);
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role=button]')) { e.preventDefault(); e.target.click(); } });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'pk-q') return pickList(e.target.value);
    const el = e.target.closest('[data-f]'); if (!el) return;
    const F = flt(el.dataset.f, {}); F[el.dataset.k] = el.value; if ('page' in F) F.page = 1; // al cambiar un filtro se vuelve a la página 1
    if (el.dataset.f === 'operaciones' && el.dataset.k === 'emp') { F.proy = ''; return render(true); } // la lista de proyectos depende de la empresa
    refresh(el.dataset.r);
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.perm) { setPerm(t.dataset.u, t.dataset.perm, t.checked); return toast('Permiso guardado'); }
    if (t.dataset.fk && t.type === 'date' && t.value && +t.value.slice(0, 4) < 1990) return; // año a medio escribir: se espera a que esté completo
    if (t.dataset.fk) { if (!can('a_edit')) { toast(NOPERM); return render(true); } if (setField(t.dataset.op, t.dataset.fk, t.value)) { const mk = t.closest('.f.mk'); if (mk) mk.classList.toggle('falta', !t.value); refreshFicha(t.dataset.op); $('#nav').innerHTML = navHtml(route()); toast('Guardado'); } return; }
    if (t.dataset.ins) { // estado de inscripción cambiado desde la lista de Inscripciones
      if (!can('a_edit')) { toast(NOPERM); return render(true); }
      const o = getOp(t.dataset.ins); setField(o.id, 'for_estadoIns', t.value);
      if (t.value === 'Inscrito' && !o.for_fInscripcion) setField(o.id, 'for_fInscripcion', iso(today()));
      if (t.value === 'Ingresado a notaría' && !o.for_fIngresoNotaria) setField(o.id, 'for_fIngresoNotaria', iso(today()));
      toast(`${o.cliente}: ${t.value}`); return refresh('rg-ins');
    }
    if (t.dataset.pdir !== undefined) { if (!can('a_params')) { toast(NOPERM); return render(true); } setDirProyecto(t.dataset.pdir, t.value.trim()); return toast(`Dirección de ${t.dataset.pdir} guardada`); }
    if (t.dataset.emp !== undefined) { if (!can('a_params')) { toast(NOPERM); return render(true); } setEmpresaProyecto(t.dataset.emp, t.value.trim()); return toast(`Empresa de ${t.dataset.emp} guardada`); }
    if (t.id === 'n-proyecto') { const e = $('#n-empresa'); if (e && !e.value) e.value = empEnProy(t.value.trim()); return; }
    if (t.dataset.tpf) { tpF()[t.dataset.tpf] = t.value; return render(true); }
    if (t.dataset.pt) { if (!can('a_params')) { toast(NOPERM); return render(true); } S.params[t.dataset.pt] = t.value.trim(); commit(); render(true); return toast('Guardado'); }
    if (t.dataset.pk) { if (!can('a_params')) { toast(NOPERM); return render(true); } S.params[t.dataset.pk] = Math.max(0, Number(t.value) || 0); commit(); return toast('Plazo actualizado'); }
    if (t.id === 'gproy') { ui.proy = t.value; return render(true); }
    if (t.id === 'actor') {
      const to = t.value, go = () => { S.actor = to; save(); render(true); };
      if (isAdmin(to) && S.adminPin && !adminSession()) return askPin('Entrar como ' + to, go, () => renderTop());
      return go();
    }
    if (t.id === 'file' && t.files[0]) { doImport(t.files[0]); t.value = ''; }
    if (t.id === 'restaurar-file' && t.files[0]) { if (!isAdmin()) toast(NOPERM); else restaurarRespaldo(t.files[0]); t.value = ''; }
    if (t.id === 'evfile' && t.files[0]) { loadEvolta(t.files[0], ui.evOp); t.value = ''; }
    if (t.id === 'minfile' && t.files[0]) { loadMinuta(t.files[0], ui.minOp); t.value = ''; }
  });
  document.addEventListener('submit', (e) => {
        if (e.target.id === 'login-form') {
      e.preventDefault(); const f = e.target, em = $('#lg-e').value.trim(), pw = $('#lg-p').value, btn = f.querySelector('button[type=submit]');
      let msg = f.querySelector('.lg-err'); if (!msg) { msg = document.createElement('p'); msg.className = 'small lg-err'; msg.setAttribute('role', 'alert'); msg.style.cssText = 'margin:0;color:var(--red)'; btn.before(msg); }
      const fin = (txt) => { clearTimeout(lento); btn.disabled = false; btn.textContent = 'Entrar'; msg.textContent = txt || ''; if (txt) toast(txt); };
      const lento = setTimeout(() => { msg.textContent = 'Está tardando más de lo normal. Revisa tu conexión o si algún bloqueador/antivirus impide conectar con Google (Firebase).'; }, 12000);
      btn.disabled = true; btn.textContent = 'Entrando…'; msg.textContent = '';
      CL.signIn(em, pw).then(() => fin(''), x => fin(AUTH_ERR[x.code] || 'No se pudo entrar: ' + (x.code || x.message)));
      return;
    }
    S.seguimientos.push({ id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), opId: f.dataset.op, ts: Date.now(), usuario: S.actor, tipo: fd.get('tipo'), etapa: fd.get('etapa'), nota, proxima: (fd.get('proxima') || '').trim(), fCompromiso: fd.get('fCompromiso') || '', resuelto: false });
    save(); f.reset(); refreshFicha(f.dataset.op); $('#nav').innerHTML = navHtml(route()); toast('Seguimiento registrado');
  });
  window.addEventListener('hashchange', () => render());

  /* ================= arranque ================= */
  function applyTheme(t, save) {
    document.documentElement.dataset.theme = t;
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'dark' ? '#13293b' : '#214e75';
    if (save) { try { localStorage.setItem('crm-mg-theme', t); } catch (e) { } }
  }
  (function initTheme() {
    let t = null; try { t = localStorage.getItem('crm-mg-theme'); } catch (e) { }
    const mq = matchMedia('(prefers-color-scheme:dark)');
    applyTheme(t || (mq.matches ? 'dark' : 'light'));
    mq.addEventListener && mq.addEventListener('change', (e) => { let s = null; try { s = localStorage.getItem('crm-mg-theme'); } catch (x) { } if (!s) applyTheme(e.matches ? 'dark' : 'light'); });
  })();
  load();
  /* ---- Cierre de sesión por inactividad (solo en modo nube) ----
     La última actividad se guarda en el navegador: así trabajar en cualquier pestaña mantiene abiertas todas. */
  const LAST_K = 'crm-mg-ultimo-uso', AVISO_MS = 60000;
  let idleMsg = '', ultimoRegistro = 0;
  const ultimaActividad = () => { try { return +localStorage.getItem(LAST_K) || Date.now(); } catch (e) { return Date.now(); } };
  function marcaActividad(forzar) {
    const now = Date.now(); if (!forzar && now - ultimoRegistro < 5000) return; // no escribir en cada movimiento del mouse
    ultimoRegistro = now; try { localStorage.setItem(LAST_K, String(now)); } catch (e) { }
    const av = $('#idle-aviso'); if (av) av.remove();
  }
  function revisarInactividad() {
    const min = +S.params.minInactivo || 0;
    if (!CL.enabled || cloudState !== 'ready' || !min) return;
    if (!navigator.onLine) { const av = $('#idle-aviso'); if (av) av.remove(); return; } // se retoma al volver internet
    const resta = min * 60000 - (Date.now() - ultimaActividad());
    if (resta <= 0) { const av = $('#idle-aviso'); if (av) av.remove(); idleMsg = `Tu sesión se cerró tras ${min} minuto${min > 1 ? 's' : ''} sin uso. Vuelve a entrar.`; if ($('#dlg').open) $('#dlg').close(); return CL.signOut(); }
    if (resta <= Math.min(AVISO_MS, min * 30000)) { // aviso el último minuto (o la mitad del tiempo, si es muy corto)
      let av = $('#idle-aviso');
      if (!av) { av = document.createElement('div'); av.id = 'idle-aviso'; av.setAttribute('role', 'alertdialog'); document.body.appendChild(av); }
      av.innerHTML = `<b>¿Sigues ahí?</b><span>Por seguridad, tu sesión se cerrará en <b>${Math.ceil(resta / 1000)} s</b> por inactividad.</span><button class="btn pri" type="button" data-act="seguir">Seguir trabajando</button>`;
    }
  }
  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(ev => document.addEventListener(ev, () => marcaActividad(), { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisarInactividad(); }); // al volver de otra ventana o de la suspensión
  setInterval(revisarInactividad, 1000);

  // aviso de conexión: sin internet se sigue trabajando y los cambios se suben solos al volver
  function avisoRed() {
    let b = $('#net-aviso');
    if (navigator.onLine) { if (b) { b.classList.add('ok'); b.innerHTML = '✓ <b>Conexión recuperada.</b> Subiendo los cambios guardados…'; setTimeout(() => { if (navigator.onLine && b) b.remove(); }, 4000); } return; }
    if (!b) { b = document.createElement('div'); b.id = 'net-aviso'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    b.classList.remove('ok'); b.innerHTML = '<b>Sin conexión a internet.</b> Puedes seguir trabajando: los cambios se guardan en esta computadora y se suben solos cuando vuelva la conexión. <span>Leer PDF de Evolta, capturas y enviar a Drive necesitan internet.</span>';
  }
  window.addEventListener('online', () => { avisoRed(); revisarInactividad(); });
  window.addEventListener('offline', avisoRed);
  if (!navigator.onLine) avisoRed();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => null);
  if (!CL.enabled) { bzLocal(); dvLocal(); cgLocal(); }
  if (CL.enabled) { CL.onAuth((u) => { if (!u) { stopCloud(); cloudState = 'login'; render(); } else { marcaActividad(true); idleMsg = ''; startCloud(u.email); } }); render(); }
  else { render(); try { if (!localStorage.getItem('crm-mg-welcome')) setTimeout(showWelcome, 350); } catch (e) { } }
  window.__CRM = { get state() { return S; }, derived: () => D };
})();
