/* =========================================================
   ENTREGAOK v18 — LÓGICA PRINCIPAL SIN PARPADEO DE LOGIN,
   PERSISTENCIA DE PESTAÑA ACTIVA Y FILTRO ESTRICTO DE ID FB
   ========================================================= */

const STORAGE_KEY = "entregaok_v18_state";
const SESSION_KEY = "entregaok_v18_session";
const ACTIVE_TAB_KEY = "entregaok_v18_active_tab";
const SCROLL_POS_KEY = "entregaok_v18_scroll_y";

let deferredInstallPrompt = null;

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function horaAhoraHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function limpiarFbId(val) {
  return (val || "").trim().replace(/^@+/, "");
}

function formatearPesos(num) {
  const n = Number(num) || 0;
  return "$" + n.toLocaleString("es-AR");
}

const PLANTILLAS_DEFAULT = {
  entrega: `Hola {cliente}, buen {dia} 👋
Te paso el resumen y los datos de tu envío:

| Confirmar asistencia {dia} ({fecha}) |
• {destino} {horario}
{notas}

🛍️ {paquetes}
• Total: {total} ({metodo})
• Alias: {alias} | Titular: {titular}`,
  deuda: `Hola {cliente}, ¿cómo estás? 😊 Te recuerdo que quedó pendiente el pago de {total} por el envío a {destino} ({fecha}).
Alias: {alias} ({titular}). ¡Gracias!`,
  retiro: `Hola {tienda}! Te escribo para coordinar el retiro en {lugar_retiro} ({fecha} {horario}).
{entrega_bloque}
{lista_nombres}
{notas_bloque}
¡Avísame cuando estés!`
};

const ESTADO_INICIAL = {
  config: {
    theme: "dark",
    pin: "",
    pinBloqueado: false,
    codigoEquipo: "EQ-7156",
    recargoCambioFecha: 1500,
    alias: "",
    titular: "",
    notaEncuentro: "",
    firebaseUrl: "https://rutaexpress-app-default-rtdb.firebaseio.com",
    repartidores: ["Persona 1", "Persona 2"],
    plantillas: { ...PLANTILLAS_DEFAULT }
  },
  miembros: [
    { nombre: "Geor", email: "georm824@gmail.com", rol: "Admin" }
  ],
  contactos: [
    { id: "c1", nombre: "Brenda", whatsapp: "5491137883671", facebookId: "brenda.ok" },
    { id: "c2", nombre: "Dalila", whatsapp: "5491157042222", facebookId: "" },
    { id: "c3", nombre: "Jesus", whatsapp: "5491127980791", facebookId: "" },
    { id: "c4", nombre: "Lourdes flores", whatsapp: "5491144935914", facebookId: "lourdes.flores" }
  ],
  tarifas: [],
  retiros: [],
  entregas: [
    {
      id: "e1",
      cliente: "Mi Isabela",
      whatsapp: "",
      facebookId: "mi.isabela.ok",
      destino: "Lanus",
      fecha: hoyISO(),
      horario: "14:00",
      monto: 2500,
      estadoPago: "pendiente",
      repartidor: "Persona 1",
      paquetes: "1 paq",
      notas: "",
      entregado: false
    },
    {
      id: "e2",
      cliente: "Lourdes flores",
      whatsapp: "5491144935914",
      facebookId: "lourdes.flores",
      destino: "Lanus",
      fecha: hoyISO(),
      horario: "14:30",
      monto: 2500,
      estadoPago: "pendiente",
      repartidor: "Persona 1",
      paquetes: "1 paq",
      notas: "",
      entregado: false
    },
    {
      id: "e3",
      cliente: "Milagros zapas",
      whatsapp: "",
      facebookId: "milagros.zapas",
      destino: "Morón mac",
      fecha: hoyISO(),
      horario: "16:00",
      monto: 3000,
      estadoPago: "efectivo",
      repartidor: "Persona 1",
      paquetes: "1 paq",
      notas: "",
      entregado: false
    }
  ],
  gastos: [],
  historial: [
    { texto: "Geor: Inició versión 18 limpia", hora: `Hoy ${horaAhoraHHMM()}` }
  ]
};

function cargarEstado() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ESTADO_INICIAL));
      return JSON.parse(JSON.stringify(ESTADO_INICIAL));
    }
    const parsed = JSON.parse(raw);
    return {
      ...ESTADO_INICIAL,
      ...parsed,
      config: {
        ...ESTADO_INICIAL.config,
        ...(parsed.config || {}),
        plantillas: {
          ...PLANTILLAS_DEFAULT,
          ...((parsed.config && parsed.config.plantillas) || {})
        }
      }
    };
  } catch (e) {
    return JSON.parse(JSON.stringify(ESTADO_INICIAL));
  }
}

let state = cargarEstado();

function guardarEstado() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function registrarActividad(accion) {
  const sesion = obtenerSesion();
  const autor = sesion ? sesion.nombre : "Usuario";
  state.historial.unshift({
    texto: `${autor}: ${accion}`,
    hora: `Hoy ${horaAhoraHHMM()}`
  });
  if (state.historial.length > 15) state.historial.length = 15;
}

/* =========================================================
   1. SESIÓN SIN PARPADEO AL REINICIAR (ARRANQUE SÍNCRONO)
   ========================================================= */
function obtenerSesion() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function guardarSesion(sesion) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(sesion));
}

function inicializarSesionSinParpadeo() {
  let sesion = obtenerSesion();
  // Si nunca cerró sesión, mantenemos la sesión activa inmediatamente antes de pintar
  if (!sesion && localStorage.getItem("entregaok_logged_out") !== "1") {
    sesion = {
      nombre: "Geor",
      email: "georm824@gmail.com",
      rol: "Administradora",
      codigoEquipo: state.config.codigoEquipo
    };
    guardarSesion(sesion);
  }

  const pLogin = document.getElementById("pantallaLogin");
  const pPin = document.getElementById("pantallaPin");
  const app = document.getElementById("appPrincipal");

  if (!sesion) {
    pLogin.classList.remove("hidden");
    pPin.classList.add("hidden");
    app.classList.add("hidden");
    return false;
  }

  if (state.config.pin && state.config.pinBloqueado) {
    pLogin.classList.add("hidden");
    pPin.classList.remove("hidden");
    app.classList.add("hidden");
    return false;
  }

  pLogin.classList.add("hidden");
  pPin.classList.add("hidden");
  app.classList.remove("hidden");

  document.getElementById("badgeRolUsuario").textContent = sesion.rol.includes("Admin") ? "👑 Admin" : "🚚 Equipo";
  document.getElementById("textoUsuarioActivo").textContent = `${sesion.nombre} • ${sesion.rol}`;
  document.getElementById("perfilNombre").textContent = sesion.nombre;
  document.getElementById("perfilEmail").textContent = sesion.email;
  return true;
}

/* =========================================================
   2. PERSISTENCIA DE PESTAÑA ACTIVA Y POSICIÓN DE SCROLL AL REINICIAR
   ========================================================= */
function cambiarPestana(tabName, guardar = true) {
  const validTabs = ["retiros", "entregas", "caja", "servicios", "mas"];
  const target = validTabs.includes(tabName) ? tabName : "entregas";

  document.querySelectorAll(".tab-view").forEach((sec) => {
    sec.classList.toggle("hidden", sec.id !== `tab-${target}`);
  });

  document.querySelectorAll(".bottom-nav .nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === target);
  });

  if (guardar) {
    localStorage.setItem(ACTIVE_TAB_KEY, target);
  }
}

window.addEventListener("scroll", () => {
  sessionStorage.setItem(SCROLL_POS_KEY, String(window.scrollY));
}, { passive: true });

/* =========================================================
   3. AGENDA AUTOMÁTICA DE CONTACTOS (WHATSAPP + ID FACEBOOK)
   ========================================================= */
function sincronizarContactoAutomatico(nombre, whatsapp, facebookId) {
  const nom = (nombre || "").trim();
  if (!nom) return;
  const wa = (whatsapp || "").trim();
  const fb = limpiarFbId(facebookId);

  const idx = state.contactos.findIndex((c) => c.nombre.toLowerCase() === nom.toLowerCase());
  if (idx >= 0) {
    if (wa) state.contactos[idx].whatsapp = wa;
    if (fb) state.contactos[idx].facebookId = fb;
  } else {
    state.contactos.unshift({
      id: "c-" + Date.now(),
      nombre: nom,
      whatsapp: wa,
      facebookId: fb
    });
  }
}

function autocompletarDesdeAgenda(nombreVal, waInputId, fbInputId) {
  const nom = (nombreVal || "").trim().toLowerCase();
  if (!nom) return;
  const encontrado = state.contactos.find((c) => c.nombre.toLowerCase() === nom);
  if (encontrado) {
    const waEl = document.getElementById(waInputId);
    const fbEl = document.getElementById(fbInputId);
    if (waEl && !waEl.value.trim() && encontrado.whatsapp) waEl.value = encontrado.whatsapp;
    if (fbEl && !fbEl.value.trim() && encontrado.facebookId) fbEl.value = encontrado.facebookId;
  }
}

function actualizarDatalistClientes() {
  const dl = document.getElementById("datalistClientes");
  dl.innerHTML = "";
  const nombres = new Set();
  state.contactos.forEach((c) => nombres.add(c.nombre));
  state.entregas.forEach((e) => nombres.add(e.cliente));
  state.retiros.forEach((r) => nombres.add(r.cliente));

  nombres.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n;
    dl.appendChild(opt);
  });
}

/* =========================================================
   4. AVISO PARA FACEBOOK (SIN MEZCLAR DÍA, LUGAR NI HORARIO)
   ========================================================= */
function poblarSelectoresHoraFb() {
  const sDesde = document.getElementById("fbHoraDesde");
  const sHasta = document.getElementById("fbHoraHasta");
  sDesde.innerHTML = "";
  sHasta.innerHTML = "";

  for (let m = 0; m < 24 * 60; m += 30) {
    const h = Math.floor(m / 60);
    const min = m % 60;
    const val = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
    const ampm = h >= 12 ? "p.m." : "a.m.";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    const label = `${h12}:${String(min).padStart(2, "0")} ${ampm}`;

    sDesde.add(new Option(label, val));
    sHasta.add(new Option(label, val));
  }
}

function sugerirFranjaHorariaActual() {
  const ahora = new Date();
  let h = ahora.getHours();
  let m = ahora.getMinutes();
  if (m > 30) {
    h += 1;
    m = 0;
  } else if (m > 0) {
    m = 30;
  }
  const ini = ((h * 60 + m) + 1440) % 1440;
  const fin = (ini + 120) % 1440;

  const toHHMM = (mins) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  document.getElementById("fbHoraDesde").value = toHHMM(ini);
  document.getElementById("fbHoraHasta").value = toHHMM(fin);
}

function textoHoraAmPm(hhmm) {
  if (!hhmm || !hhmm.includes(":")) return hhmm;
  const [hStr, mStr] = hhmm.split(":");
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  const ampm = h >= 12 ? "p.m." : "a.m.";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function textoHoraAMinutos(txt) {
  if (!txt) return null;
  const clean = txt.toLowerCase().trim();
  const match = clean.match(/(\d{1,2})(?::(\d{2}))?/);
  if (!match) return null;
  let h = parseInt(match[1], 10);
  const m = match[2] ? parseInt(match[2], 10) : 0;
  if ((clean.includes("pm") || clean.includes("p.m") || (h >= 1 && h <= 7 && clean.includes("hs"))) && h < 12) {
    h += 12;
  }
  return h * 60 + m;
}

function normalizarTextoLugar(txt) {
  return (txt || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

function actualizarChipsLugaresFb(fechaSel) {
  const cont = document.getElementById("chipsLugaresFb");
  cont.innerHTML = "";
  const lugaresSet = new Set(["Morón mac", "Paracone", "Lanús", "Merlo"]);

  state.entregas.forEach((e) => {
    if (!fechaSel || e.fecha === fechaSel) lugaresSet.add(e.destino);
  });
  state.retiros.forEach((r) => {
    if (!fechaSel || r.fecha === fechaSel) lugaresSet.add(r.lugar);
  });

  lugaresSet.forEach((lug) => {
    if (!lug) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip-btn";
    btn.textContent = `📍 ${lug}`;
    btn.addEventListener("click", () => {
      document.getElementById("fbLugar").value = lug;
      renderizarAvisoFacebook();
    });
    cont.appendChild(btn);
  });
}

function renderizarAvisoFacebook() {
  const fecha = document.getElementById("fbFecha").value;
  const repartidor = document.getElementById("fbRepartidor").value;
  const lugarRaw = document.getElementById("fbLugar").value.trim();
  const lugarNorm = normalizarTextoLugar(lugarRaw);
  const desde = document.getElementById("fbHoraDesde").value;
  const hasta = document.getElementById("fbHoraHasta").value;
  const filtrarHorario = document.getElementById("fbFiltrarHorario").checked;
  const filtrarLugar = document.getElementById("fbFiltrarLugarExacto").checked;
  const soloPendientes = document.getElementById("fbSoloPendientes").checked;

  const minDesde = textoHoraAMinutos(desde);
  const minHasta = textoHoraAMinutos(hasta);

  // Unificar entregas y retiros con su día, lugar, horario e ID FB individual
  const todos = [
    ...state.entregas.map((e) => ({
      id: e.id,
      origenLista: "entregas",
      tipo: "Entrega",
      cliente: e.cliente,
      facebookId: e.facebookId || (state.contactos.find((c) => c.nombre.toLowerCase() === e.cliente.toLowerCase())?.facebookId || ""),
      lugar: e.destino,
      fecha: e.fecha,
      horario: e.horario,
      repartidor: e.repartidor,
      pendiente: !e.entregado
    })),
    ...state.retiros.map((r) => ({
      id: r.id,
      origenLista: "retiros",
      tipo: "Retiro",
      cliente: r.cliente,
      facebookId: r.facebookId || (state.contactos.find((c) => c.nombre.toLowerCase() === r.cliente.toLowerCase())?.facebookId || ""),
      lugar: r.lugar,
      fecha: r.fecha,
      horario: r.horario,
      repartidor: r.repartidor,
      pendiente: !r.retirado
    }))
  ];

  const filtrados = todos.filter((item) => {
    // 1. Filtro estricto por DÍA
    if (fecha && item.fecha !== fecha) return false;

    // 2. Filtro por repartidor
    if (repartidor && repartidor !== "Todos" && item.repartidor !== repartidor) return false;

    // 3. Filtro solo pendientes
    if (soloPendientes && !item.pendiente) return false;

    // 4. Filtro estricto por LUGAR (no mezcla lugares si hay uno elegido)
    if (filtrarLugar && lugarNorm) {
      const itemLugarNorm = normalizarTextoLugar(item.lugar);
      if (itemLugarNorm !== lugarNorm && !itemLugarNorm.includes(lugarNorm)) return false;
    }

    // 5. Filtro estricto por FRANJA HORARIA (no mezcla turnos/horarios)
    if (filtrarHorario && minDesde !== null && minHasta !== null) {
      const minItem = textoHoraAMinutos(item.horario);
      // Si filtramos por horario y el pedido no tiene horario asignado o cae fuera de la franja, se excluye
      if (minItem === null) return false;
      if (minDesde <= minHasta) {
        if (minItem < minDesde || minItem > minHasta) return false;
      } else {
        if (minItem < minDesde && minItem > minHasta) return false;
      }
    }

    return true;
  });

  document.getElementById("fbCount").textContent = filtrados.length;
  const box = document.getElementById("fbListaDetectados");
  box.innerHTML = "";

  if (filtrados.length === 0) {
    box.innerHTML = `<p class="small muted">No hay pedidos que coincidan con ese día, lugar y horario.</p>`;
  }

  // Deduplicar menciones manteniendo el orden
  const mencionesUnicas = [];
  const vistas = new Set();

  filtrados.forEach((item) => {
    const fbClean = limpiarFbId(item.facebookId);
    const mencion = fbClean ? `@${fbClean}` : `@${item.cliente}`;
    if (!vistas.has(mencion.toLowerCase())) {
      vistas.add(mencion.toLowerCase());
      mencionesUnicas.push(mencion);
    }

    const row = document.createElement("div");
    row.className = "detected-row";
    row.innerHTML = `
      <div>
        <strong>${mencion}</strong> <span class="tag-mini">${item.tipo}</span>
        <div class="small muted">📍 ${item.lugar} • 🕒 ${item.horario || "Sin hora"} • 📅 ${item.fecha}</div>
      </div>
      ${fbClean
        ? `<span class="pill-offline">✓ ID FB</span>`
        : `<button type="button" class="btn btn-dark btn-sm">+ ID FB</button>`}
    `;

    const btnAdd = row.querySelector("button");
    if (btnAdd) {
      btnAdd.addEventListener("click", () => {
        const nuevo = prompt(`Ingresá el ID o usuario de Facebook de ${item.cliente}:`, "");
        if (nuevo && nuevo.trim()) {
          const limpio = limpiarFbId(nuevo);
          if (item.origenLista === "entregas") {
            const target = state.entregas.find((x) => x.id === item.id);
            if (target) target.facebookId = limpio;
          } else {
            const target = state.retiros.find((x) => x.id === item.id);
            if (target) target.facebookId = limpio;
          }
          sincronizarContactoAutomatico(item.cliente, "", limpio);
          guardarEstado();
          renderizarTodo();
          renderizarAvisoFacebook();
        }
      });
    }

    box.appendChild(row);
  });

  const diaTexto = fecha === hoyISO() ? "hoy" : `el ${fecha}`;
  const lugarTexto = lugarRaw ? ` en ${lugarRaw}` : "";
  const listaTexto = mencionesUnicas.length > 0 ? mencionesUnicas.join("
") : "(Sin personas en esta franja y lugar)";

  document.getElementById("fbTextoFinal").value =
    `Buenas chicas, las menciono a todas a quienes tengo que entregarles y retirarles los pedidos ${diaTexto} de ${textoHoraAmPm(desde)} hasta las ${textoHoraAmPm(hasta)}${lugarTexto}:

${listaTexto}`;
}

/* =========================================================
   5. RENDERIZADO DE RETIROS, ENTREGAS, CAJA, SERVICIOS Y MÁS
   ========================================================= */
function poblarSelectoresRepartidores() {
  document.querySelectorAll(".select-repartidor").forEach((sel) => {
    const prev = sel.value;
    sel.innerHTML = "";
    if (sel.id.startsWith("filtro") || sel.id === "fbRepartidor") {
      sel.add(new Option("Todos", "Todos"));
    }
    state.config.repartidores.forEach((rep) => {
      sel.add(new Option(rep, rep));
    });
    if (prev) sel.value = prev;
  });
}

function renderizarRetiros() {
  const cont = document.getElementById("listaRetiros");
  const fFecha = document.getElementById("filtroFechaRetiros").value;
  const fRep = document.getElementById("filtroRepartidorRetiros").value;
  const q = document.getElementById("buscarRetiros").value.trim().toLowerCase();

  const lista = state.retiros.filter((r) => {
    if (fFecha && r.fecha !== fFecha) return false;
    if (fRep && fRep !== "Todos" && r.repartidor !== fRep) return false;
    if (q) {
      const hay = `${r.cliente} ${r.lugar} ${r.zonaEntrega} ${r.facebookId} ${r.whatsapp}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  cont.innerHTML = "";
  if (lista.length === 0) {
    cont.innerHTML = `<div class="card text-center muted">No hay retiros cargados para este filtro.</div>`;
    return;
  }

  lista.forEach((r) => {
    const card = document.createElement("div");
    card.className = "card order-item-card";
    card.innerHTML = `
      <div class="card-row-between">
        <div>
          <strong>${r.cliente}</strong>
          <div class="small muted">📍 Retirar en: ${r.lugar} ${r.horario ? `• 🕒 ${r.horario}` : ""}</div>
          ${r.zonaEntrega ? `<div class="small text-blue">🚚 Entrega a: ${r.zonaEntrega} ${r.destinatario ? `(${r.destinatario})` : ""}</div>` : ""}
          <div class="small muted mt-4">
            ${r.whatsapp ? `📱 ${r.whatsapp} ` : ""}
            ${r.facebookId ? `📘 @${limpiarFbId(r.facebookId)} ` : ""}
            • 👤 ${r.repartidor}
          </div>
        </div>
        <span class="status-pill ${r.retirado ? "pill-green" : "pill-amber"}">${r.retirado ? "Retirado" : "Pendiente"}</span>
      </div>
      <div class="card-actions-row mt-8">
        <button type="button" class="btn btn-green btn-sm" data-act="toggle">${r.retirado ? "↩ Pendiente" : "✓ Retirado"}</button>
        <button type="button" class="btn btn-dark btn-sm" data-act="wa">💬 WA</button>
        <button type="button" class="btn btn-dark btn-sm" data-act="edit">✏️</button>
        <button type="button" class="btn btn-red-outline btn-sm" data-act="del">🗑️</button>
      </div>
    `;

    card.querySelector('[data-act="toggle"]').onclick = () => {
      r.retirado = !r.retirado;
      registrarActividad(`Marcó ${r.retirado ? "RETIRADO" : "PENDIENTE"} retiro de ${r.cliente}`);
      guardarEstado();
      renderizarTodo();
    };

    card.querySelector('[data-act="wa"]').onclick = () => {
      const msg = state.config.plantillas.retiro
        .replace("{tienda}", r.cliente)
        .replace("{lugar_retiro}", r.lugar)
        .replace("{fecha}", r.fecha)
        .replace("{horario}", r.horario || "")
        .replace("{entrega_bloque}", r.zonaEntrega ? `Destino: ${r.zonaEntrega}` : "")
        .replace("{lista_nombres}", r.destinatario || "")
        .replace("{notas_bloque}", r.notas || "");
      const tel = (r.whatsapp || "").replace(/\D/g, "");
      window.open(`https://wa.me/${tel}?text=${encodeURIComponent(msg)}`, "_blank");
    };

    card.querySelector('[data-act="edit"]').onclick = () => abrirModalRetiro(r);
    card.querySelector('[data-act="del"]').onclick = () => {
      state.retiros = state.retiros.filter((x) => x.id !== r.id);
      registrarActividad(`Eliminó retiro de ${r.cliente}`);
      guardarEstado();
      renderizarTodo();
    };

    cont.appendChild(card);
  });
}

function renderizarEntregas() {
  const cont = document.getElementById("listaEntregas");
  const fFecha = document.getElementById("filtroFechaEntregas").value;
  const fRep = document.getElementById("filtroRepartidorEntregas").value;
  const q = document.getElementById("buscarEntregas").value.trim().toLowerCase();

  const lista = state.entregas.filter((e) => {
    if (fFecha && e.fecha !== fFecha) return false;
    if (fRep && fRep !== "Todos" && e.repartidor !== fRep) return false;
    if (q) {
      const hay = `${e.cliente} ${e.destino} ${e.facebookId} ${e.whatsapp}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  cont.innerHTML = "";
  if (lista.length === 0) {
    cont.innerHTML = `<div class="card text-center muted">No hay entregas cargadas para este filtro.</div>`;
    return;
  }

  lista.forEach((e) => {
    const pagoTag =
      e.estadoPago === "efectivo"
        ? `<span class="tag-ef">EF ${formatearPesos(e.monto)}</span>`
        : e.estadoPago === "transferencia"
        ? `<span class="tag-tr">TR ${formatearPesos(e.monto)}</span>`
        : `<span class="tag-pend">⏳ Debe ${formatearPesos(e.monto)}</span>`;

    const card = document.createElement("div");
    card.className = "card order-item-card";
    card.innerHTML = `
      <div class="card-row-between">
        <div>
          <strong>${e.cliente}</strong> ${pagoTag}
          <div class="small muted">📍 ${e.destino} ${e.horario ? `• 🕒 ${e.horario}` : ""}</div>
          <div class="small muted mt-4">
            ${e.whatsapp ? `📱 ${e.whatsapp} ` : ""}
            ${e.facebookId ? `📘 @${limpiarFbId(e.facebookId)} ` : ""}
            • 👤 ${e.repartidor}
          </div>
        </div>
        <span class="status-pill ${e.entregado ? "pill-green" : "pill-blue"}">${e.entregado ? "Entregado" : "Pendiente"}</span>
      </div>
      <div class="card-actions-row mt-8">
        <button type="button" class="btn btn-green btn-sm" data-act="toggle">${e.entregado ? "↩ Pendiente" : "✓ Entregado"}</button>
        <button type="button" class="btn btn-dark btn-sm" data-act="wa">💬 WA</button>
        <button type="button" class="btn btn-dark btn-sm" data-act="edit">✏️</button>
        <button type="button" class="btn btn-red-outline btn-sm" data-act="del">🗑️</button>
      </div>
    `;

    card.querySelector('[data-act="toggle"]').onclick = () => {
      e.entregado = !e.entregado;
      registrarActividad(`Marcó ${e.entregado ? "ENTREGADO" : "PENDIENTE"} de ${e.cliente}`);
      guardarEstado();
      renderizarTodo();
    };

    card.querySelector('[data-act="wa"]').onclick = () => {
      const msg = state.config.plantillas.entrega
        .replace(/{cliente}/g, e.cliente)
        .replace(/{dia}/g, e.fecha === hoyISO() ? "hoy" : e.fecha)
        .replace(/{fecha}/g, e.fecha)
        .replace(/{destino}/g, e.destino)
        .replace(/{horario}/g, e.horario || "")
        .replace(/{notas}/g, e.notas || "")
        .replace(/{paquetes}/g, e.paquetes || "1 paq")
        .replace(/{total}/g, formatearPesos(e.monto))
        .replace(/{metodo}/g, e.estadoPago)
        .replace(/{alias}/g, state.config.alias || "-")
        .replace(/{titular}/g, state.config.titular || "-");
      const tel = (e.whatsapp || "").replace(/\D/g, "");
      window.open(`https://wa.me/${tel}?text=${encodeURIComponent(msg)}`, "_blank");
    };

    card.querySelector('[data-act="edit"]').onclick = () => abrirModalEntrega(e);
    card.querySelector('[data-act="del"]').onclick = () => {
      state.entregas = state.entregas.filter((x) => x.id !== e.id);
      registrarActividad(`Eliminó entrega de ${e.cliente}`);
      guardarEstado();
      renderizarTodo();
    };

    cont.appendChild(card);
  });
}

let periodoCajaActual = "mes";
let filtroMovTipo = "todos";

function renderizarCaja() {
  const hoy = hoyISO();
  const mesPrefijo = hoy.slice(0, 7);

  const filtrarFechaCaja = (fechaStr) => {
    if (!fechaStr) return true;
    if (periodoCajaActual === "dia") return fechaStr === hoy;
    if (periodoCajaActual === "mes") return fechaStr.startsWith(mesPrefijo);
    return true;
  };

  const entregasCobradas = state.entregas.filter(
    (e) => (e.estadoPago === "efectivo" || e.estadoPago === "transferencia") && filtrarFechaCaja(e.fecha)
  );
  const gastosPeriodo = state.gastos.filter((g) => filtrarFechaCaja(g.fecha));
  const deudores = state.entregas.filter((e) => e.estadoPago === "pendiente" && (Number(e.monto) || 0) > 0);

  let ingEf = 0, ingTr = 0, gasEf = 0, gasTr = 0;
  entregasCobradas.forEach((e) => {
    const m = Number(e.monto) || 0;
    if (e.estadoPago === "efectivo") ingEf += m;
    else ingTr += m;
  });
  gastosPeriodo.forEach((g) => {
    const m = Number(g.monto) || 0;
    if (g.medio === "efectivo") gasEf += m;
    else gasTr += m;
  });

  const totalIng = ingEf + ingTr;
  const totalGas = gasEf + gasTr;
  const balance = totalIng - totalGas;

  document.getElementById("kpiIngresos").textContent = `+${formatearPesos(totalIng)}`;
  document.getElementById("kpiCobrosCount").textContent = `${entregasCobradas.length} cobros`;
  document.getElementById("kpiGastos").textContent = `-${formatearPesos(totalGas)}`;
  document.getElementById("kpiSalidasCount").textContent = `${gastosPeriodo.length} salidas`;
  document.getElementById("kpiBalance").textContent = formatearPesos(balance);

  document.getElementById("cajaEfectivoNeto").textContent = formatearPesos(ingEf - gasEf);
  document.getElementById("cajaEfectivoIn").textContent = `Ingresos: +${formatearPesos(ingEf)}`;
  document.getElementById("cajaEfectivoOut").textContent = `Gastos: -${formatearPesos(gasEf)}`;

  document.getElementById("cajaTransfNeto").textContent = formatearPesos(ingTr - gasTr);
  document.getElementById("cajaTransfIn").textContent = `Ingresos: +${formatearPesos(ingTr)}`;
  document.getElementById("cajaTransfOut").textContent = `Gastos: -${formatearPesos(gasTr)}`;

  document.getElementById("cajaIngresosEnvios").textContent = formatearPesos(totalIng);

  const totalDeuda = deudores.reduce((acc, d) => acc + (Number(d.monto) || 0), 0);
  document.getElementById("textoDeudoresCount").textContent = `${deudores.length} pagos pendientes en total`;
  document.getElementById("totalPorCobrar").textContent = formatearPesos(totalDeuda);

  // Rendimiento por repartidor
  const rendBox = document.getElementById("listaRendimientoRepartidores");
  rendBox.innerHTML = "";
  state.config.repartidores.forEach((rep) => {
    const cobradoRep = entregasCobradas
      .filter((e) => e.repartidor === rep)
      .reduce((a, b) => a + (Number(b.monto) || 0), 0);
    const deudaRep = deudores
      .filter((e) => e.repartidor === rep)
      .reduce((a, b) => a + (Number(b.monto) || 0), 0);

    const row = document.createElement("div");
    row.className = "sub-card";
    row.innerHTML = `
      <div class="card-row-between">
        <strong>${rep}</strong>
        <strong class="text-green">+${formatearPesos(cobradoRep)}</strong>
      </div>
      <div class="card-row-between small muted mt-4">
        <span>Neto período: ${formatearPesos(cobradoRep)}</span>
        <span class="text-amber">Por cobrar: ${formatearPesos(deudaRep)}</span>
      </div>
    `;
    rendBox.appendChild(row);
  });

  // Movimientos detallados
  const movBox = document.getElementById("listaMovimientosDetallados");
  const qMov = document.getElementById("buscarMovimientos").value.trim().toLowerCase();
  movBox.innerHTML = "";

  const movimientos = [
    ...entregasCobradas.map((e) => ({
      tipo: "ingreso",
      fecha: e.fecha,
      badge: e.estadoPago === "efectivo" ? "EF" : "TR",
      titulo: `${e.cliente} → ${e.destino}`,
      sub: e.repartidor,
      monto: Number(e.monto) || 0
    })),
    ...gastosPeriodo.map((g) => ({
      tipo: "gasto",
      fecha: g.fecha,
      badge: g.medio === "efectivo" ? "EF" : "TR",
      titulo: g.concepto,
      sub: g.repartidor,
      monto: Number(g.monto) || 0
    }))
  ].filter((m) => {
    if (filtroMovTipo !== "todos" && m.tipo !== filtroMovTipo) return false;
    if (qMov && !`${m.titulo} ${m.sub}`.toLowerCase().includes(qMov)) return false;
    return true;
  });

  if (movimientos.length === 0) {
    movBox.innerHTML = `<p class="small muted text-center">Sin movimientos registrados.</p>`;
  } else {
    movimientos.forEach((m) => {
      const el = document.createElement("div");
      el.className = "sub-card card-row-between";
      el.innerHTML = `
        <div>
          <span class="small muted">${m.fecha === hoy ? "Hoy" : m.fecha}</span>
          <span class="${m.badge === "EF" ? "tag-ef" : "tag-tr"}">${m.badge}</span>
          <div class="mt-4"><strong>${m.titulo}</strong></div>
          <div class="small muted">${m.sub}</div>
        </div>
        <div class="text-right">
          <strong class="${m.tipo === "ingreso" ? "text-green" : "text-red"}">${m.tipo === "ingreso" ? "+" : "-"}${formatearPesos(m.monto)}</strong>
          <div class="small muted">${m.tipo === "ingreso" ? "Cobro" : "Salida"}</div>
        </div>
      `;
      movBox.appendChild(el);
    });
  }
}

function renderizarDeudoresModal() {
  const box = document.getElementById("listaModalDeudores");
  const deudores = state.entregas.filter((e) => e.estadoPago === "pendiente" && (Number(e.monto) || 0) > 0);
  box.innerHTML = "";

  if (deudores.length === 0) {
    box.innerHTML = `<p class="small muted text-center">¡No hay pagos pendientes!</p>`;
    return;
  }

  deudores.forEach((d) => {
    const card = document.createElement("div");
    card.className = "sub-card";
    card.innerHTML = `
      <div class="card-row-between">
        <strong>${d.cliente}</strong>
        <strong class="text-amber">${formatearPesos(d.monto)}</strong>
      </div>
      <div class="small muted mt-4">📅 ${d.fecha === hoyISO() ? "Hoy" : d.fecha} • Destino: ${d.destino}</div>
      <div class="small ${d.whatsapp ? "text-blue" : "muted"} mt-4">${d.whatsapp ? `📱 WA: ${d.whatsapp}` : "Sin teléfono cargado"}</div>
      <div class="row-gap-8 mt-8">
        <button type="button" class="btn btn-green btn-sm flex-1" data-pay="1">✓ Marcar como Pagado</button>
        ${d.whatsapp ? `<button type="button" class="btn btn-green btn-sm" data-claim="1">Reclamar WA</button>` : ""}
      </div>
    `;

    card.querySelector('[data-pay="1"]').onclick = () => {
      d.estadoPago = "transferencia";
      registrarActividad(`Marcó PAGADO entrega de ${d.cliente}`);
      guardarEstado();
      renderizarDeudoresModal();
      renderizarTodo();
    };

    const btnClaim = card.querySelector('[data-claim="1"]');
    if (btnClaim) {
      btnClaim.onclick = () => {
        const msg = state.config.plantillas.deuda
          .replace(/{cliente}/g, d.cliente)
          .replace(/{total}/g, formatearPesos(d.monto))
          .replace(/{destino}/g, d.destino)
          .replace(/{fecha}/g, d.fecha)
          .replace(/{alias}/g, state.config.alias || "-")
          .replace(/{titular}/g, state.config.titular || "-");
        const tel = d.whatsapp.replace(/\D/g, "");
        window.open(`https://wa.me/${tel}?text=${encodeURIComponent(msg)}`, "_blank");
      };
    }

    box.appendChild(card);
  });
}

function renderizarServicios() {
  document.getElementById("inputRecargoCambioFecha").value = state.config.recargoCambioFecha;
  const cont = document.getElementById("listaTarifas");
  cont.innerHTML = "";

  if (state.tarifas.length === 0) {
    cont.innerHTML = `<div class="card text-center muted">Todavía no cargaste tarifas</div>`;
    return;
  }

  state.tarifas.forEach((t) => {
    const card = document.createElement("div");
    card.className = "card card-row-between";
    card.innerHTML = `
      <div>
        <strong>${t.zona}</strong>
        <div class="small text-green">${formatearPesos(t.precio)}</div>
      </div>
      <button type="button" class="btn btn-red-outline btn-sm">🗑️</button>
    `;
    card.querySelector("button").onclick = () => {
      state.tarifas = state.tarifas.filter((x) => x.id !== t.id);
      guardarEstado();
      renderizarServicios();
    };
    cont.appendChild(card);
  });
}

function renderizarSeccionMas() {
  document.getElementById("codigoEquipoTexto").textContent = state.config.codigoEquipo;

  // Miembros
  const mBox = document.getElementById("listaMiembrosEquipo");
  mBox.innerHTML = "";
  state.miembros.forEach((m) => {
    const el = document.createElement("div");
    el.className = "sub-card card-row-between";
    el.innerHTML = `
      <div>
        <strong>${m.nombre} (Vos)</strong>
        <div class="small muted">${m.email}</div>
      </div>
      <span class="role-badge">👑 ${m.rol}</span>
    `;
    mBox.appendChild(el);
  });

  // Historial actividad
  const hBox = document.getElementById("listaHistorialActividad");
  hBox.innerHTML = "";
  state.historial.forEach((h) => {
    const el = document.createElement("div");
    el.className = "sub-card card-row-between small";
    el.innerHTML = `<span class="text-green">${h.texto}</span><span class="muted">${h.hora}</span>`;
    hBox.appendChild(el);
  });

  // Agenda de contactos (WA + ID FB)
  const cBox = document.getElementById("listaContactosAgenda");
  const qC = document.getElementById("buscarContactos").value.trim().toLowerCase();
  cBox.innerHTML = "";
  state.contactos
    .filter((c) => !qC || `${c.nombre} ${c.whatsapp} ${c.facebookId}`.toLowerCase().includes(qC))
    .forEach((c) => {
      const el = document.createElement("div");
      el.className = "sub-card card-row-between";
      el.innerHTML = `
        <div>
          <strong>${c.nombre}</strong>
          <div class="small text-blue">${c.whatsapp || "Sin WA"} ${c.facebookId ? `• 📘 @${limpiarFbId(c.facebookId)}` : ""}</div>
        </div>
        <div class="row-gap-6">
          ${c.whatsapp ? `<a class="btn btn-green btn-sm" href="https://wa.me/${c.whatsapp.replace(/\D/g, "")}" target="_blank">WA</a>` : ""}
          <button type="button" class="btn btn-dark btn-sm" data-edit="1">✏️</button>
          <button type="button" class="btn btn-red-outline btn-sm" data-del="1">🗑️</button>
        </div>
      `;
      el.querySelector('[data-edit="1"]').onclick = () => {
        document.getElementById("contactoEditId").value = c.id;
        document.getElementById("contactoNombre").value = c.nombre;
        document.getElementById("contactoWhatsapp").value = c.whatsapp || "";
        document.getElementById("contactoFacebookId").value = c.facebookId || "";
        document.getElementById("modalContacto").classList.remove("hidden");
      };
      el.querySelector('[data-del="1"]').onclick = () => {
        state.contactos = state.contactos.filter((x) => x.id !== c.id);
        guardarEstado();
        renderizarSeccionMas();
      };
      cBox.appendChild(el);
    });

  // Repartidores
  const rBox = document.getElementById("listaRepartidoresConfig");
  rBox.innerHTML = "";
  state.config.repartidores.forEach((rep, idx) => {
    const el = document.createElement("div");
    el.className = "sub-card card-row-between";
    el.innerHTML = `
      <span>🟢 <strong>${rep}</strong></span>
      <button type="button" class="btn btn-red-outline btn-sm">Quitar</button>
    `;
    el.querySelector("button").onclick = () => {
      if (state.config.repartidores.length <= 1) return;
      state.config.repartidores.splice(idx, 1);
      guardarEstado();
      renderizarTodo();
    };
    rBox.appendChild(el);
  });

  // Plantillas y campos
  document.getElementById("tplWhatsappEntrega").value = state.config.plantillas.entrega;
  document.getElementById("tplWhatsappDeuda").value = state.config.plantillas.deuda;
  document.getElementById("tplWhatsappRetiro").value = state.config.plantillas.retiro;
  document.getElementById("cfgAlias").value = state.config.alias;
  document.getElementById("cfgTitular").value = state.config.titular;
  document.getElementById("cfgNotaEncuentro").value = state.config.notaEncuentro;
  document.getElementById("cfgFirebaseUrl").value = state.config.firebaseUrl;
}

function renderizarTodo() {
  document.body.setAttribute("data-theme", state.config.theme || "dark");
  poblarSelectoresRepartidores();
  actualizarDatalistClientes();
  renderizarRetiros();
  renderizarEntregas();
  renderizarCaja();
  renderizarServicios();
  renderizarSeccionMas();
}

/* =========================================================
   6. MODALES Y FORMULARIOS
   ========================================================= */
function abrirModalRetiro(item = null) {
  document.getElementById("formRetiro").reset();
  document.getElementById("retiroEditId").value = item ? item.id : "";
  document.getElementById("tituloModalRetiro").textContent = item ? "✏️ Editar Retiro" : "📦 Agendar Retiro";
  document.getElementById("retiroFecha").value = item ? item.fecha : hoyISO();
  if (item) {
    document.getElementById("retiroCliente").value = item.cliente;
    document.getElementById("retiroWhatsapp").value = item.whatsapp || "";
    document.getElementById("retiroFacebookId").value = item.facebookId || "";
    document.getElementById("retiroLugar").value = item.lugar;
    document.getElementById("retiroZonaEntrega").value = item.zonaEntrega || "";
    document.getElementById("retiroDestinatario").value = item.destinatario || "";
    document.getElementById("retiroHorario").value = item.horario || "";
    document.getElementById("retiroRepartidor").value = item.repartidor;
    document.getElementById("retiroPaquetes").value = item.paquetes || "";
    document.getElementById("retiroNotas").value = item.notas || "";
  }
  document.getElementById("modalRetiro").classList.remove("hidden");
}

function abrirModalEntrega(item = null) {
  document.getElementById("formEntrega").reset();
  document.getElementById("entregaEditId").value = item ? item.id : "";
  document.getElementById("tituloModalEntrega").textContent = item ? "✏️ Editar Entrega" : "🚚 Agendar Entrega";
  document.getElementById("entregaFecha").value = item ? item.fecha : hoyISO();
  if (item) {
    document.getElementById("entregaCliente").value = item.cliente;
    document.getElementById("entregaWhatsapp").value = item.whatsapp || "";
    document.getElementById("entregaFacebookId").value = item.facebookId || "";
    document.getElementById("entregaDestino").value = item.destino;
    document.getElementById("entregaHorario").value = item.horario || "";
    document.getElementById("entregaMonto").value = item.monto ?? 2500;
    document.getElementById("entregaEstadoPago").value = item.estadoPago || "pendiente";
    document.getElementById("entregaRepartidor").value = item.repartidor;
    document.getElementById("entregaPaquetes").value = item.paquetes || "";
    document.getElementById("entregaNotas").value = item.notas || "";
  }
  document.getElementById("modalEntrega").classList.remove("hidden");
}

/* =========================================================
   7. EVENTOS DE INTERFAZ Y DESCARGA PWA
   ========================================================= */
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const btnInstalar = document.getElementById("btnInstalarPwaDirecto");
  if (btnInstalar) btnInstalar.classList.remove("hidden");
});

document.addEventListener("DOMContentLoaded", () => {
  const activo = inicializarSesionSinParpadeo();

  // Restaurar pestaña exacta donde estaba el usuario antes de reiniciar
  const ultimaTab = localStorage.getItem(ACTIVE_TAB_KEY) || "entregas";
  cambiarPestana(ultimaTab, false);

  // Fechas por defecto en filtros
  document.getElementById("filtroFechaRetiros").value = "";
  document.getElementById("filtroFechaEntregas").value = "";
  document.getElementById("fbFecha").value = hoyISO();

  poblarSelectoresHoraFb();
  sugerirFranjaHorariaActual();
  renderizarTodo();

  // Restaurar posición de scroll al reiniciar
  const savedScroll = Number(sessionStorage.getItem(SCROLL_POS_KEY) || 0);
  if (activo && savedScroll > 0) {
    requestAnimationFrame(() => window.scrollTo(0, savedScroll));
  }

  // Navegación inferior
  document.querySelectorAll(".bottom-nav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      cambiarPestana(btn.dataset.tab, true);
      window.scrollTo(0, 0);
    });
  });

  // Cerrar modales
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.closeModal).classList.add("hidden");
    });
  });

  // Login / PIN / Logout
  document.getElementById("formLogin").addEventListener("submit", (e) => {
    e.preventDefault();
    localStorage.removeItem("entregaok_logged_out");
    const sesion = {
      nombre: document.getElementById("loginNombre").value.trim(),
      email: document.getElementById("loginEmail").value.trim(),
      rol: document.getElementById("loginRol").value,
      codigoEquipo: document.getElementById("loginCodigoEquipo").value.trim() || state.config.codigoEquipo
    };
    guardarSesion(sesion);
    inicializarSesionSinParpadeo();
  });

  document.getElementById("btnCerrarSesion").addEventListener("click", () => {
    localStorage.removeItem(SESSION_KEY);
    localStorage.setItem("entregaok_logged_out", "1");
    inicializarSesionSinParpadeo();
  });

  document.getElementById("btnCambiarPin").addEventListener("click", () => {
    const nuevo = prompt("Ingresá un PIN numérico de 4 dígitos (vacío para quitar):", state.config.pin || "");
    if (nuevo !== null) {
      state.config.pin = nuevo.trim().slice(0, 4);
      guardarEstado();
      alert(state.config.pin ? "PIN configurado." : "PIN eliminado.");
    }
  });

  const bloquearApp = () => {
    if (!state.config.pin) {
      alert("Primero configurá un PIN de 4 dígitos en Más → Cambiar PIN.");
      return;
    }
    state.config.pinBloqueado = true;
    guardarEstado();
    inicializarSesionSinParpadeo();
  };
  document.getElementById("btnBloquearPinTop").addEventListener("click", bloquearApp);
  document.getElementById("btnBloquearPinMas").addEventListener("click", bloquearApp);

  document.getElementById("formDesbloquearPin").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = document.getElementById("inputPinDesbloqueo").value.trim();
    if (val === state.config.pin) {
      state.config.pinBloqueado = false;
      guardarEstado();
      document.getElementById("inputPinDesbloqueo").value = "";
      inicializarSesionSinParpadeo();
    } else {
      alert("PIN incorrecto.");
    }
  });

  // Botones superiores
  document.getElementById("btnTemasTop").addEventListener("click", () => {
    cambiarPestana("mas", true);
    document.getElementById("cardTemas").scrollIntoView({ behavior: "smooth" });
  });

  document.getElementById("btnAbrirEquipo").addEventListener("click", () => {
    cambiarPestana("mas", true);
    window.scrollTo(0, 0);
  });

  document.getElementById("btnAbrirAvisoFb").addEventListener("click", () => {
    document.getElementById("fbFecha").value = hoyISO();
    document.getElementById("fbLugar").value = "";
    sugerirFranjaHorariaActual();
    actualizarChipsLugaresFb(hoyISO());
    renderizarAvisoFacebook();
    document.getElementById("modalAvisoFb").classList.remove("hidden");
  });

  // Instalar PWA en pantalla principal
  document.getElementById("btnInstalarPwaDirecto").addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
  });

  // Retiros
  document.getElementById("btnNuevoRetiro").addEventListener("click", () => abrirModalRetiro());
  document.getElementById("retiroCliente").addEventListener("change", (e) => {
    autocompletarDesdeAgenda(e.target.value, "retiroWhatsapp", "retiroFacebookId");
  });
  document.getElementById("formRetiro").addEventListener("submit", (e) => {
    e.preventDefault();
    const editId = document.getElementById("retiroEditId").value;
    const data = {
      id: editId || "ret-" + Date.now(),
      cliente: document.getElementById("retiroCliente").value.trim(),
      whatsapp: document.getElementById("retiroWhatsapp").value.trim(),
      facebookId: limpiarFbId(document.getElementById("retiroFacebookId").value),
      lugar: document.getElementById("retiroLugar").value.trim(),
      zonaEntrega: document.getElementById("retiroZonaEntrega").value.trim(),
      destinatario: document.getElementById("retiroDestinatario").value.trim(),
      fecha: document.getElementById("retiroFecha").value,
      horario: document.getElementById("retiroHorario").value.trim(),
      repartidor: document.getElementById("retiroRepartidor").value,
      paquetes: document.getElementById("retiroPaquetes").value.trim(),
      notas: document.getElementById("retiroNotas").value.trim(),
      retirado: false
    };

    if (editId) {
      const idx = state.retiros.findIndex((x) => x.id === editId);
      if (idx >= 0) {
        data.retirado = state.retiros[idx].retirado;
        state.retiros[idx] = data;
      }
      registrarActividad(`Editó retiro de ${data.cliente} (${data.lugar})`);
    } else {
      state.retiros.unshift(data);
      registrarActividad(`Anotó retiro de ${data.cliente} (${data.lugar})`);
    }

    sincronizarContactoAutomatico(data.cliente, data.whatsapp, data.facebookId);
    guardarEstado();
    document.getElementById("modalRetiro").classList.add("hidden");
    renderizarTodo();
  });

  // Entregas
  document.getElementById("btnNuevaEntrega").addEventListener("click", () => abrirModalEntrega());
  document.getElementById("entregaCliente").addEventListener("change", (e) => {
    autocompletarDesdeAgenda(e.target.value, "entregaWhatsapp", "entregaFacebookId");
  });
  document.getElementById("formEntrega").addEventListener("submit", (e) => {
    e.preventDefault();
    const editId = document.getElementById("entregaEditId").value;
    const data = {
      id: editId || "ent-" + Date.now(),
      cliente: document.getElementById("entregaCliente").value.trim(),
      whatsapp: document.getElementById("entregaWhatsapp").value.trim(),
      facebookId: limpiarFbId(document.getElementById("entregaFacebookId").value),
      destino: document.getElementById("entregaDestino").value.trim(),
      fecha: document.getElementById("entregaFecha").value,
      horario: document.getElementById("entregaHorario").value.trim(),
      monto: Number(document.getElementById("entregaMonto").value) || 0,
      estadoPago: document.getElementById("entregaEstadoPago").value,
      repartidor: document.getElementById("entregaRepartidor").value,
      paquetes: document.getElementById("entregaPaquetes").value.trim(),
      notas: document.getElementById("entregaNotas").value.trim(),
      entregado: false
    };

    if (editId) {
      const idx = state.entregas.findIndex((x) => x.id === editId);
      if (idx >= 0) {
        data.entregado = state.entregas[idx].entregado;
        state.entregas[idx] = data;
      }
      registrarActividad(`Editó entrega de ${data.cliente} (${data.destino})`);
    } else {
      state.entregas.unshift(data);
      registrarActividad(`Anotó entrega para ${data.cliente} (${data.destino})`);
    }

    sincronizarContactoAutomatico(data.cliente, data.whatsapp, data.facebookId);
    guardarEstado();
    document.getElementById("modalEntrega").classList.add("hidden");
    renderizarTodo();
  });

  // Filtros en vivo
  ["filtroFechaRetiros", "filtroRepartidorRetiros", "buscarRetiros"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderizarRetiros);
    document.getElementById(id).addEventListener("change", renderizarRetiros);
  });

  ["filtroFechaEntregas", "filtroRepartidorEntregas", "buscarEntregas"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderizarEntregas);
    document.getElementById(id).addEventListener("change", renderizarEntregas);
  });

  // Aviso Facebook filtros estrictos
  ["fbFecha", "fbRepartidor", "fbLugar", "fbHoraDesde", "fbHoraHasta", "fbFiltrarHorario", "fbFiltrarLugarExacto", "fbSoloPendientes"].forEach((id) => {
    document.getElementById(id).addEventListener("input", () => {
      if (id === "fbFecha") actualizarChipsLugaresFb(document.getElementById("fbFecha").value);
      renderizarAvisoFacebook();
    });
    document.getElementById(id).addEventListener("change", () => {
      if (id === "fbFecha") actualizarChipsLugaresFb(document.getElementById("fbFecha").value);
      renderizarAvisoFacebook();
    });
  });

  document.getElementById("btnLimpiarLugarFb").addEventListener("click", () => {
    document.getElementById("fbLugar").value = "";
    renderizarAvisoFacebook();
  });

  document.getElementById("btnRefrescarHoraFb").addEventListener("click", () => {
    sugerirFranjaHorariaActual();
    renderizarAvisoFacebook();
  });

  document.getElementById("btnCopiarAvisoFb").addEventListener("click", async () => {
    const txt = document.getElementById("fbTextoFinal").value;
    try {
      await navigator.clipboard.writeText(txt);
      alert("¡Publicación copiada para pegar en Facebook!");
    } catch (e) {
      const el = document.getElementById("fbTextoFinal");
      el.select();
      document.execCommand("copy");
      alert("Publicación copiada.");
    }
  });

  // Caja y Deudores
  document.querySelectorAll("#cajaPeriodoTabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#cajaPeriodoTabs button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      periodoCajaActual = btn.dataset.periodo;
      renderizarCaja();
    });
  });

  document.querySelectorAll("#filtroTipoMovimiento button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#filtroTipoMovimiento button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      filtroMovTipo = btn.dataset.tipo;
      renderizarCaja();
    });
  });

  document.getElementById("buscarMovimientos").addEventListener("input", renderizarCaja);

  document.getElementById("btnVerDeudores").addEventListener("click", () => {
    renderizarDeudoresModal();
    document.getElementById("modalDeudores").classList.remove("hidden");
  });

  document.getElementById("btnAbrirGasto").addEventListener("click", () => {
    document.getElementById("formGasto").reset();
    document.getElementById("gastoFecha").value = hoyISO();
    document.getElementById("modalGasto").classList.remove("hidden");
  });

  document.getElementById("formGasto").addEventListener("submit", (e) => {
    e.preventDefault();
    const g = {
      id: "g-" + Date.now(),
      concepto: document.getElementById("gastoConcepto").value.trim(),
      monto: Number(document.getElementById("gastoMonto").value) || 0,
      medio: document.getElementById("gastoMedio").value,
      fecha: document.getElementById("gastoFecha").value,
      repartidor: document.getElementById("gastoRepartidor").value
    };
    state.gastos.unshift(g);
    registrarActividad(`Anotó gasto: ${g.concepto} (-${formatearPesos(g.monto)})`);
    guardarEstado();
    document.getElementById("modalGasto").classList.add("hidden");
    renderizarTodo();
  });

  // Servicios y Tarifas
  document.getElementById("btnGuardarRecargo").addEventListener("click", () => {
    state.config.recargoCambioFecha = Number(document.getElementById("inputRecargoCambioFecha").value) || 0;
    guardarEstado();
    alert("Recargo guardado.");
  });

  document.getElementById("btnAbrirNuevaTarifa").addEventListener("click", () => {
    document.getElementById("formTarifa").reset();
    document.getElementById("modalTarifa").classList.remove("hidden");
  });

  document.getElementById("formTarifa").addEventListener("submit", (e) => {
    e.preventDefault();
    state.tarifas.push({
      id: "t-" + Date.now(),
      zona: document.getElementById("tarifaZona").value.trim(),
      precio: Number(document.getElementById("tarifaPrecio").value) || 0
    });
    guardarEstado();
    document.getElementById("modalTarifa").classList.add("hidden");
    renderizarServicios();
  });

  // Configuración en Más
  document.querySelectorAll("#selectorTemas .swatch").forEach((sw) => {
    sw.addEventListener("click", () => {
      document.querySelectorAll("#selectorTemas .swatch").forEach((x) => x.classList.remove("active"));
      sw.classList.add("active");
      state.config.theme = sw.dataset.theme;
      document.body.setAttribute("data-theme", state.config.theme);
      guardarEstado();
    });
  });

  document.getElementById("btnNuevoContacto").addEventListener("click", () => {
    document.getElementById("formContacto").reset();
    document.getElementById("contactoEditId").value = "";
    document.getElementById("modalContacto").classList.remove("hidden");
  });

  document.getElementById("formContacto").addEventListener("submit", (e) => {
    e.preventDefault();
    const editId = document.getElementById("contactoEditId").value;
    const nombre = document.getElementById("contactoNombre").value.trim();
    const whatsapp = document.getElementById("contactoWhatsapp").value.trim();
    const facebookId = limpiarFbId(document.getElementById("contactoFacebookId").value);

    if (editId) {
      const c = state.contactos.find((x) => x.id === editId);
      if (c) {
        c.nombre = nombre;
        c.whatsapp = whatsapp;
        c.facebookId = facebookId;
      }
    } else {
      sincronizarContactoAutomatico(nombre, whatsapp, facebookId);
    }
    guardarEstado();
    document.getElementById("modalContacto").classList.add("hidden");
    renderizarTodo();
  });

  document.getElementById("buscarContactos").addEventListener("input", renderizarSeccionMas);

  document.getElementById("btnAgregarRepartidor").addEventListener("click", () => {
    const nombre = prompt("Nombre del nuevo repartidor:");
    if (nombre && nombre.trim()) {
      state.config.repartidores.push(nombre.trim());
      guardarEstado();
      renderizarTodo();
    }
  });

  document.querySelectorAll("[data-reset-tpl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.resetTpl;
      state.config.plantillas[k] = PLANTILLAS_DEFAULT[k];
      guardarEstado();
      renderizarSeccionMas();
    });
  });

  document.getElementById("btnGuardarPlantillas").addEventListener("click", () => {
    state.config.plantillas.entrega = document.getElementById("tplWhatsappEntrega").value;
    state.config.plantillas.deuda = document.getElementById("tplWhatsappDeuda").value;
    state.config.plantillas.retiro = document.getElementById("tplWhatsappRetiro").value;
    state.config.alias = document.getElementById("cfgAlias").value.trim();
    state.config.titular = document.getElementById("cfgTitular").value.trim();
    state.config.notaEncuentro = document.getElementById("cfgNotaEncuentro").value.trim();
    guardarEstado();
    alert("¡Todos los textos y datos quedaron guardados!");
  });

  document.getElementById("btnGenerarCodigoEquipo").addEventListener("click", () => {
    state.config.codigoEquipo = "EQ-" + Math.floor(1000 + Math.random() * 9000);
    guardarEstado();
    renderizarSeccionMas();
  });

  document.getElementById("btnCopiarCodigoEquipo").addEventListener("click", () => {
    navigator.clipboard?.writeText(state.config.codigoEquipo);
    alert("Código copiado: " + state.config.codigoEquipo);
  });

  document.getElementById("btnGuardarFirebase").addEventListener("click", () => {
    state.config.firebaseUrl = document.getElementById("cfgFirebaseUrl").value.trim();
    guardarEstado();
    alert("URL de Firebase guardada.");
  });

  document.getElementById("btnSincronizarAhora").addEventListener("click", () => {
    guardarEstado();
    alert("Datos sincronizados y guardados localmente.");
  });

  document.getElementById("btnCopiarReporteDia").addEventListener("click", () => {
    const hoy = hoyISO();
    const entHoy = state.entregas.filter((e) => e.fecha === hoy);
    const retHoy = state.retiros.filter((r) => r.fecha === hoy);
    const txt = `📊 Reporte EntregaOk (${hoy})
• Entregas hoy: ${entHoy.length}
• Retiros hoy: ${retHoy.length}`;
    navigator.clipboard?.writeText(txt);
    alert("Reporte del día copiado.");
  });

  document.getElementById("btnDescargarBackup").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `EntregaOk-v18-respaldo-${hoyISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("inputRestaurarBackup").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        state = { ...ESTADO_INICIAL, ...parsed };
        guardarEstado();
        renderizarTodo();
        alert("Respaldo restaurado correctamente.");
      } catch (err) {
        alert("El archivo JSON no es válido.");
      }
    };
    reader.readAsText(file);
  });
});
