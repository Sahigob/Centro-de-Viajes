import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, setPersistence,
  browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, collection, query, where, getDocs, doc, getDoc
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Configuración pública ya utilizada por las aplicaciones originales.
// No se añaden proyectos Firebase ni se modifican sus reglas.
const appRutasConfig = {
  apiKey: "AIzaSyByi9lTT4kN4YbD8cneKLmTm05RzCAgPhI",
  authDomain: "organizador-de-visitas-f10ad.firebaseapp.com",
  projectId: "organizador-de-visitas-f10ad",
  storageBucket: "organizador-de-visitas-f10ad.firebasestorage.app",
  messagingSenderId: "737024476908",
  appId: "1:737024476908:web:09cf2cc99ac0b7352f07c9"
};
const memoriaConfig = {
  apiKey: "AIzaSyC4s-GNcFg1Zk2wDKAioR7XbK7HljfIo5Q",
  authDomain: "memoria-de-viaje.firebaseapp.com",
  projectId: "memoria-de-viaje",
  storageBucket: "memoria-de-viaje.firebasestorage.app",
  messagingSenderId: "751356712380",
  appId: "1:751356712380:web:4d035eb19eca7e0e53c7b9",
  measurementId: "G-7QSVC3ZQ81"
};

const appRutasApp = initializeApp(appRutasConfig, "centro-app-rutas");
const memoriaApp = initializeApp(memoriaConfig, "centro-memoria");
const appRutasAuth = getAuth(appRutasApp);
const memoriaAuth = getAuth(memoriaApp);
const appRutasDb = getFirestore(appRutasApp);
const memoriaDb = getFirestore(memoriaApp);

const $ = id => document.getElementById(id);
const state = {
  clients: [], places: [], selectedIds: new Set(), candidates: [], chosenCandidateIds: new Set(), manualAddedIds: new Set(),
  plan: [], activeCategory: "all", connectedRutas: false, connectedMemoria: false, placeDistances: new Map(), placeDistanceError: "", placeDistanceLoading: false
};
const categoryLabels = {
  comer: "Restaurante", cafe: "Cafetería", dormir: "Alojamiento",
  comprar: "Compras", gasolinera: "Gasolinera", otros: "Otro lugar"
};
const categoryIcons = { comer:"🍽️", cafe:"☕", dormir:"🏨", comprar:"🛍️", gasolinera:"⛽", otros:"📍" };

function setSource(name, ok, message) {
  const dot = $(name === "rutas" ? "appRutasDot" : "memoriaDot");
  const label = $(name === "rutas" ? "appRutasStatus" : "memoriaStatus");
  dot.classList.toggle("ok", ok);
  dot.classList.toggle("bad", !ok);
  label.textContent = message;
  if (name === "rutas") state.connectedRutas = ok;
  else state.connectedMemoria = ok;
  updateConnectionBadge();
}
function updateConnectionBadge() {
  const badge = $("connectionBadge");
  const count = Number(state.connectedRutas) + Number(state.connectedMemoria);
  badge.textContent = count === 2 ? "2 aplicaciones conectadas" : count === 1 ? "1 aplicación conectada" : "Sin conectar";
  badge.classList.toggle("connected", count === 2);
}
function safeNumber(value) { const n = Number(value); return Number.isFinite(n) ? n : null; }
function hasCoordinates(item) { return safeNumber(item.lat) !== null && safeNumber(item.lng ?? item.lon) !== null; }
function normalizeClient(data, id) {
  return { id, name: String(data.name || data.address || "Cliente sin nombre"), address: String(data.address || ""), lat: safeNumber(data.lat), lng: safeNumber(data.lng ?? data.lon), notes: String(data.notes || "") };
}
function normalizePlace(data, id) {
  return { id, name: String(data.name || "Lugar guardado"), category: String(data.category || "otros"), city: String(data.city || ""), address: String(data.address || ""), lat: safeNumber(data.lat), lng: safeNumber(data.lng), rating: data.rating || "", notes: String(data.notes || ""), menuUrl: String(data.menuUrl || "") };
}
function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[ch]);
}
function clientLocation(client) { return [client.lat, client.lng].every(Number.isFinite) ? `${client.lat.toFixed(5)}, ${client.lng.toFixed(5)}` : "Sin coordenadas"; }
function getSelectedClients() { return state.clients.filter(c => state.selectedIds.has(c.id)); }
function getPlanStops() { return state.plan; }

async function connectApps(email, password) {
  await Promise.all([setPersistence(appRutasAuth, browserSessionPersistence), setPersistence(memoriaAuth, browserSessionPersistence)]);
  const results = await Promise.allSettled([
    signInWithEmailAndPassword(appRutasAuth, email, password),
    signInWithEmailAndPassword(memoriaAuth, email, password)
  ]);
  const [rutasResult, memoriaResult] = results;
  if (rutasResult.status === "fulfilled") {
    setSource("rutas", true, "Sesión iniciada");
    try {
      const uid = rutasResult.value.user.uid;
      const snapshot = await getDocs(query(collection(appRutasDb, "clientes"), where("userId", "==", uid)));
      state.clients = snapshot.docs.map(d => normalizeClient(d.data(), d.id)).filter(c => c.name);
      state.clients.sort((a,b) => a.name.localeCompare(b.name, "es"));
      renderClients();
      setSource("rutas", true, `${state.clients.length} clientes cargados`);
    } catch (error) {
      state.clients = [];
      renderClients();
      setSource("rutas", false, explainFirestoreError(error));
    }
  } else {
    setSource("rutas", false, explainAuthError(rutasResult.reason));
  }
  if (memoriaResult.status === "fulfilled") {
    setSource("memoria", true, "Sesión iniciada");
    try {
      const uid = memoriaResult.value.user.uid;
      const authorization = await getDoc(doc(memoriaDb, "authorizedUsers", uid));
      if (!authorization.exists()) throw new Error("Esta cuenta no está autorizada en Memoria de Viajes.");
      const snapshot = await getDocs(collection(memoriaDb, "users", uid, "places"));
      state.places = snapshot.docs.map(d => normalizePlace(d.data(), d.id)).filter(p => p.name);
      renderPlaces();
      setSource("memoria", true, `${state.places.length} lugares cargados`);
    } catch (error) {
      state.places = [];
      renderPlaces();
      setSource("memoria", false, explainFirestoreError(error));
    }
  } else {
    setSource("memoria", false, explainAuthError(memoriaResult.reason));
  }
  const success = state.connectedRutas || state.connectedMemoria;
  if (success) {
    $("loginView").classList.add("hidden");
    $("workspace").classList.remove("hidden");
    $("logoutBtn").classList.remove("hidden");
    $("loginMessage").textContent = "";
    const todayLocal = new Date();
$("routeDate").value = `${todayLocal.getFullYear()}-${String(todayLocal.getMonth()+1).padStart(2,"0")}-${String(todayLocal.getDate()).padStart(2,"0")}`;
renderAll();
  } else {
    $("loginMessage").textContent = "No se ha podido iniciar sesión en ninguna aplicación. Comprueba el correo y la contraseña.";
  }
}
function explainAuthError(error) {
  const code = error?.code || "";
  if (["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"].includes(code)) return "Credenciales no válidas en este Firebase";
  if (code === "auth/too-many-requests") return "Demasiados intentos; inténtalo más tarde";
  if (code === "auth/network-request-failed") return "Sin conexión de red";
  return error?.message || "No se pudo iniciar sesión";
}
function explainFirestoreError(error) {
  if (String(error?.message || "").includes("no está autorizada")) return error.message;
  if (error?.code === "permission-denied") return "Firebase ha denegado la lectura (reglas de seguridad)";
  if (error?.code === "unavailable") return "Servicio temporalmente no disponible";
  return error?.message || "No se pudieron leer los datos";
}

function renderClients() {
  const term = $("clientSearch").value.trim().toLocaleLowerCase("es");
  const filtered = state.clients.filter(c => `${c.name} ${c.address} ${c.notes}`.toLocaleLowerCase("es").includes(term));
  $("clientCount").textContent = `${state.clients.length} clientes`;
  $("clientList").innerHTML = filtered.length ? filtered.map(c => `
    <label class="client-row ${state.selectedIds.has(c.id) ? "selected" : ""}">
      <input class="client-check" type="checkbox" data-client-id="${escapeHtml(c.id)}" ${state.selectedIds.has(c.id) ? "checked" : ""} ${hasCoordinates(c) ? "" : "disabled"}>
      <span class="client-meta"><strong>${escapeHtml(c.name)}</strong><small>${escapeHtml(c.address || "Dirección no indicada")} · ${escapeHtml(clientLocation(c))}</small></span>
    </label>`).join("") : `<div class="empty-state">${state.clients.length ? "No hay clientes que coincidan con la búsqueda." : "No se han podido cargar clientes de AppRutas."}</div>`;
  $("selectedCount").textContent = `${state.selectedIds.size} ${state.selectedIds.size === 1 ? "cliente seleccionado" : "clientes seleccionados"}`;
  $("findNearbyBtn").disabled = state.selectedIds.size === 0;
  $("clearSelectionBtn").disabled = state.selectedIds.size === 0;
}
function renderPlaces() {
  const selected = getSelectedClients().filter(hasCoordinates);
  let filtered = state.places.filter(p => state.activeCategory === "all" || p.category === state.activeCategory);
  $("placeCount").textContent = `${state.places.length} lugares`;
  if (!state.places.length) {
    $("placesList").innerHTML = `<div class="empty-state">No hay lugares disponibles o Memoria de Viajes no está conectada.</div>`;
    return;
  }
  const withDistances = filtered.map(p => ({ ...p, distance: state.placeDistances.has(p.id) ? state.placeDistances.get(p.id) : null }));
  if (selected.length && !state.placeDistanceLoading && !state.placeDistanceError) {
    const radius = Number($("radiusSelect").value);
    filtered = withDistances.filter(p => p.distance !== null && p.distance <= radius);
  }
  const visiblePlaces = selected.length ? withDistances.filter(p => filtered.some(f => f.id === p.id)) : withDistances;
  visiblePlaces.sort((a,b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  const note = selected.length && state.placeDistanceError ? `<div class="empty-state">${escapeHtml(state.placeDistanceError)}</div>` : "";
  const loading = selected.length && state.placeDistanceLoading ? `<div class="empty-state">Calculando distancias por carretera de tus lugares guardados…</div>` : "";
  const empty = selected.length ? "No tienes guardado ningún lugar de esta categoría cerca de los clientes seleccionados." : "No tienes lugares guardados en esta categoría.";
  $("placesList").innerHTML = note + loading + (visiblePlaces.length ? visiblePlaces.map(p => `
    <article class="place-row"><span class="place-icon">${categoryIcons[p.category] || "📍"}</span><span><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(categoryLabels[p.category] || "Lugar guardado")} · ${escapeHtml(p.address || p.city || "Sin dirección")}</small></span>${p.distance !== null ? `<span class="distance">${p.distance.toFixed(1).replace(".",",")} km</span>` : ""}</article>`).join("") : (loading || note ? "" : `<div class="empty-state">${empty}</div>`));
}
async function refreshPlaceDistances() {
  const anchors = getSelectedClients().filter(hasCoordinates);
  state.placeDistances.clear(); state.placeDistanceError = ""; state.placeDistanceLoading = false;
  if (!anchors.length || !state.places.length) { renderPlaces(); return; }
  const nearby = state.places.filter(p => hasCoordinates(p) && anchors.some(a => haversineKm(p.lat,p.lng,a.lat,a.lng) <= 70));
  if (!nearby.length) { renderPlaces(); return; }
  state.placeDistanceLoading = true; renderPlaces();
  try {
    const routed = await fetchRoadDistances(nearby, anchors);
    routed.forEach(p => state.placeDistances.set(p.id,p.distanceKm));
  } catch (error) { state.placeDistanceError = "No se han podido calcular ahora las distancias por carretera de tus lugares guardados."; }
  state.placeDistanceLoading = false;
  renderPlaces();
}
function haversineKm(lat1, lon1, lat2, lon2) {
  const rad = n => n * Math.PI / 180;
  const dLat = rad(lat2-lat1), dLon = rad(lon2-lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(dLon/2)**2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
function renderNearbyResults() {
  const items = state.candidates;
  $("nearbyPanel").classList.toggle("hidden", !items.length);
  $("nearbySummary").textContent = `${items.length} clientes dentro de ${$("radiusSelect").value} km por carretera de alguno de los clientes concertados.`;
  $("nearbyResults").innerHTML = items.length ? items.map(c => `
    <label class="candidate-card ${state.chosenCandidateIds.has(c.id) ? "chosen" : ""}">
      <input type="checkbox" data-candidate-id="${escapeHtml(c.id)}" ${state.chosenCandidateIds.has(c.id) ? "checked" : ""}>
      <span><strong>${escapeHtml(c.name)}</strong><small>${escapeHtml(c.address || "Dirección no indicada")}<br>Próximo a: ${escapeHtml(c.nearestName)}</small></span>
      <span class="candidate-distance">${c.distanceKm.toFixed(1).replace(".",",")} km</span>
    </label>`).join("") : `<div class="empty-state">No se han encontrado otros clientes dentro de este radio. Puedes ampliar la distancia.</div>`;
  $("extraSelectedCount").textContent = `${state.chosenCandidateIds.size} añadidos a la planificación`;
  $("addChosenBtn").disabled = state.chosenCandidateIds.size === 0;
}
function renderPlan() {
  $("planCount").textContent = `${state.plan.length} paradas`;
  $("planList").innerHTML = state.plan.length ? state.plan.map((p,i) => `
    <div class="plan-row"><span class="plan-number">${i+1}</span><div><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.address || "Dirección no indicada")}</small></div><button class="remove-stop" type="button" data-remove-stop="${escapeHtml(p.id)}" aria-label="Quitar ${escapeHtml(p.name)}">×</button></div>`).join("") : `<div class="empty-state">Selecciona los clientes concertados para empezar.</div>`;
  const ready = state.plan.length >= 1 && state.plan.every(hasCoordinates);
  $("exportPlanBtn").disabled = state.plan.length === 0;
  $("sendOrderedBtn").disabled = !ready;
  $("sendOptimizedBtn").disabled = !ready;
  $("openGoogleMapsOrderedBtn").disabled = !ready;
  $("openGoogleMapsOptimizedBtn").disabled = !ready;
}
function renderAll() { renderClients(); renderPlaces(); renderPlan(); renderNearbyResults(); }

async function fetchRoadDistances(candidates, anchors) {
  // OSRM Table es un servicio público sin clave ni facturación. Se consulta por bloques pequeños.
  // Las distancias son de conducción, no distancias en línea recta.
  const output = [];
  const chunkSize = 35;
  for (let offset=0; offset<candidates.length; offset+=chunkSize) {
    const chunk = candidates.slice(offset, offset+chunkSize);
    const points = [...chunk, ...anchors];
    const coords = points.map(p => `${p.lng},${p.lat}`).join(";");
    const sources = chunk.map((_,i)=>i).join(";");
    const destinations = anchors.map((_,i)=>chunk.length+i).join(";");
    const url = `https://router.project-osrm.org/table/v1/driving/${coords}?sources=${sources}&destinations=${destinations}&annotations=distance`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`El servicio de distancias no responde (HTTP ${response.status}).`);
    const data = await response.json();
    if (data.code !== "Ok" || !Array.isArray(data.distances)) throw new Error("No se han podido calcular las distancias por carretera.");
    for (let i=0;i<chunk.length;i++) {
      const values = data.distances[i] || [];
      let best = Infinity, bestAnchor = -1;
      values.forEach((meters,j)=>{ if (Number.isFinite(meters) && meters < best) { best=meters; bestAnchor=j; } });
      if (bestAnchor >= 0) output.push({ ...chunk[i], distanceKm: best/1000, nearestName: anchors[bestAnchor].name });
    }
  }
  return output;
}
async function findNearbyClients() {
  const anchors = getSelectedClients().filter(hasCoordinates);
  if (!anchors.length) return;
  const selected = state.selectedIds;
  const possible = state.clients.filter(c => !selected.has(c.id) && hasCoordinates(c));
  if (!possible.length) {
    state.candidates=[]; state.chosenCandidateIds.clear(); renderNearbyResults();
    $("nearbyPanel").classList.remove("hidden");
    return;
  }
  const button = $("findNearbyBtn");
  button.disabled = true; button.textContent = "Calculando distancias…";
  $("nearbyPanel").classList.remove("hidden");
  $("nearbyResults").innerHTML = `<div class="empty-state">Calculando distancias por carretera…</div>`;
  try {
    // Prefiltro geométrico generoso para evitar consultar toda la cartera al servicio de rutas.
    const maxRoadKm = Number($("radiusSelect").value);
    const shortlist = possible.filter(c => anchors.some(a => haversineKm(c.lat,c.lng,a.lat,a.lng) <= maxRoadKm*1.6));
    const routed = await fetchRoadDistances(shortlist, anchors);
    state.candidates = routed.filter(c => c.distanceKm <= maxRoadKm).sort((a,b)=>a.distanceKm-b.distanceKm);
    state.chosenCandidateIds.clear();
    renderNearbyResults();
  } catch (error) {
    state.candidates=[];
    $("nearbyResults").innerHTML = `<div class="empty-state">${escapeHtml(error.message)}<br>Vuelve a intentarlo más tarde. No mostraremos distancias en línea recta como si fueran distancias por carretera.</div>`;
    $("nearbyPanel").classList.remove("hidden");
  } finally {
    button.disabled = state.selectedIds.size===0;
    button.textContent = "Buscar clientes cercanos";
  }
}
function addSelectedToPlan() {
  const additions = state.candidates.filter(c => state.chosenCandidateIds.has(c.id));
  for (const c of additions) if (!state.plan.some(p=>p.id===c.id)) { state.plan.push({id:c.id,name:c.name,address:c.address,lat:c.lat,lng:c.lng}); state.manualAddedIds.add(c.id); }
  renderPlan();
  $("nearbyPanel").classList.add("hidden");
}
function syncPlanFromSelection() {
  const chosen = getSelectedClients().map(c=>({id:c.id,name:c.name,address:c.address,lat:c.lat,lng:c.lng}));
  const extras = state.plan.filter(p=>state.manualAddedIds.has(p.id));
  state.plan = [...chosen, ...extras];
  renderPlan();
}
function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data,null,2)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href=url; a.download=filename; a.click();
  URL.revokeObjectURL(url);
}
function exportPlan() {
  if (!state.plan.length) return;
  const payload = {format:"centro-viajes-plan",version:1,name:$("planName").value.trim() || "Mi viaje",createdAt:new Date().toISOString(),stops:state.plan.map(p=>({id:p.id,name:p.name,address:p.address,lat:p.lat,lng:p.lng}))};
  const slug = payload.name.toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "mi-viaje";
  downloadJson(payload,`${slug}.json`);
}
async function importPlan(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.format !== "centro-viajes-plan" || data.version !== 1 || !Array.isArray(data.stops)) throw new Error("El archivo no es una planificación válida de Centro de Viajes.");
    const stops = data.stops.map((p,i)=>({id:String(p.id || `import-${i}-${p.name}`),name:String(p.name || "Parada"),address:String(p.address || ""),lat:safeNumber(p.lat),lng:safeNumber(p.lng)}));
    if (!stops.length || stops.some(p=>!hasCoordinates(p))) throw new Error("La planificación contiene paradas sin coordenadas.");
    state.plan=stops; state.selectedIds=new Set(stops.filter(p=>state.clients.some(c=>c.id===p.id)).map(p=>p.id));
    state.manualAddedIds=new Set(stops.filter(p=>!state.selectedIds.has(p.id)).map(p=>p.id));
    $("planName").value=String(data.name || "Viaje recuperado"); renderAll(); refreshPlaceDistances();
  } catch(error) { alert(error.message || "No se ha podido recuperar el archivo."); }
  finally { $("importPlanInput").value=""; }
}

function buildGoogleMapsUrl(stops) {
  const destination = stops[stops.length - 1];
  const params = new URLSearchParams({
    api: "1",
    destination: `${destination.lat},${destination.lng}`,
    travelmode: "driving",
    dir_action: "navigate"
  });
  const waypoints = stops.slice(0, -1).map(p => `${p.lat},${p.lng}`);
  if (waypoints.length) params.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function openGoogleMapsOrdered() {
  if (!state.plan.length || state.plan.some(p => !hasCoordinates(p))) return;
  if (state.plan.length > 4) {
    alert("Google Maps admite hasta 3 paradas intermedias en móviles. Divide esta planificación en grupos de hasta 4 destinos para no dejar visitas fuera del recorrido.");
    return;
  }
  window.location.href = buildGoogleMapsUrl(state.plan);
}

async function openGoogleMapsOptimized() {
  if (!state.plan.length || state.plan.some(p => !hasCoordinates(p))) return;
  if (state.plan.length > 4) {
    alert("Google Maps admite hasta 3 paradas intermedias en móviles. Divide esta planificación en grupos de hasta 4 destinos para no dejar visitas fuera del recorrido.");
    return;
  }
  if (state.plan.length < 3) {
    window.location.href = buildGoogleMapsUrl(state.plan);
    return;
  }

  const button = $("openGoogleMapsOptimizedBtn");
  button.disabled = true;
  const originalText = button.textContent;
  button.textContent = "Calculando orden…";

  try {
    if (!navigator.geolocation) throw new Error("Este navegador no permite obtener tu ubicación para optimizar el recorrido.");
    const position = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false, timeout: 12000, maximumAge: 60000
      });
    });
    const origin = {lat: position.coords.latitude, lng: position.coords.longitude};
    const stops = state.plan;
    const coordinates = [origin, ...stops].map(p => `${p.lng},${p.lat}`).join(";");
    const url = `https://router.project-osrm.org/trip/v1/driving/${coordinates}?source=first&destination=last&roundtrip=false&overview=false`;
    const response = await fetch(url);
    if (!response.ok) throw new Error("El servicio gratuito de cálculo de rutas no responde ahora mismo.");
    const data = await response.json();
    if (data.code !== "Ok" || !Array.isArray(data.waypoints)) {
      throw new Error("No se ha podido calcular un orden optimizado para estas visitas.");
    }
    const ordered = data.waypoints
      .map((waypoint, inputIndex) => ({waypoint, inputIndex}))
      .filter(item => item.inputIndex > 0)
      .sort((a,b) => a.waypoint.waypoint_index - b.waypoint.waypoint_index)
      .map(item => stops[item.inputIndex - 1]);
    if (ordered.length !== stops.length) throw new Error("El cálculo no ha devuelto todas las paradas.");
    window.location.href = buildGoogleMapsUrl(ordered);
  } catch (error) {
    let message = error?.message || "No se ha podido optimizar el recorrido.";
    if (error?.code === 1) message = "Has denegado el permiso de ubicación. Permítelo en el navegador para optimizar el recorrido.";
    else if (error?.code === 2) message = "No se ha podido determinar tu ubicación. Comprueba el GPS e inténtalo de nuevo.";
    else if (error?.code === 3) message = "La localización ha tardado demasiado. Inténtalo de nuevo.";
    alert(message);
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

async function openPrevision(routeMode) {
  if (!state.plan.length || state.plan.some(p=>!hasCoordinates(p))) return;
  const originText = $("routeOrigin").value.trim();
  if (!originText) { alert("Indica el punto de salida del viaje."); return; }
  const popup = window.open("about:blank", "_blank");
  if (!popup) { alert("El navegador ha bloqueado la nueva pestaña. Permite las ventanas emergentes para abrir Previsión Viajes."); return; }
  popup.opener = null;
  popup.document.title = "Preparando Previsión Viajes";
  popup.document.body.innerHTML = "<p style='font-family:system-ui;padding:24px'>Preparando el recorrido…</p>";
  try {
    const geoResponse = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(originText)}`, {headers:{"Accept":"application/json"}});
    if (!geoResponse.ok) throw new Error("No se ha podido localizar el punto de salida.");
    const geo = await geoResponse.json();
    if (!geo.length) throw new Error("No se ha encontrado el punto de salida. Comprueba la dirección o el nombre del hotel.");
    const origin = {name:originText,address:originText,lat:Number(geo[0].lat),lon:Number(geo[0].lon)};
    const stops = [origin, ...state.plan.map(p=>({name:p.name,address:p.address,lat:Number(p.lat),lon:Number(p.lng)}))];
    const date = $("routeDate").value || new Date().toISOString().slice(0,10);
    const departure = $("routeDeparture").value || "09:00";
    const payload = {version:1,date,departure,routeMode,stops};
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let binary=""; bytes.forEach(b=>binary+=String.fromCharCode(b));
    const encoded = btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
    popup.location.href = `https://enlace386.github.io/Previsi-n-Viaje/#pv=${encoded}`;
  } catch(error) { popup.close(); alert(error.message || "No se ha podido preparar la ruta."); }
}

$("loginForm").addEventListener("submit", async event=>{
  event.preventDefault();
  const email=$("email").value.trim(), password=$("password").value;
  if (!email || !password) return;
  $("loginBtn").disabled=true; $("loginBtn").textContent="Conectando…"; $("loginMessage").textContent="";
  try { await connectApps(email,password); }
  catch(error) { $("loginMessage").textContent=error.message || "No se ha podido conectar."; }
  finally { $("loginBtn").disabled=false; $("loginBtn").textContent="Conectar mis aplicaciones"; $("password").value=""; }
});
$("logoutBtn").addEventListener("click",async()=>{
  await Promise.allSettled([signOut(appRutasAuth),signOut(memoriaAuth)]);
  state.clients=[]; state.places=[]; state.selectedIds.clear(); state.plan=[]; state.manualAddedIds.clear(); state.candidates=[];
  setSource("rutas",false,"Sesión cerrada"); setSource("memoria",false,"Sesión cerrada");
  $("workspace").classList.add("hidden"); $("loginView").classList.remove("hidden"); $("logoutBtn").classList.add("hidden");
  renderAll();
});
$("clientSearch").addEventListener("input",renderClients);
$("radiusSelect").addEventListener("change",()=>{ renderPlaces(); if (!$("nearbyPanel").classList.contains("hidden") && state.selectedIds.size) findNearbyClients(); else renderNearbyResults(); });
$("clientList").addEventListener("change",event=>{
  const id=event.target.dataset.clientId; if(!id) return;
  if(event.target.checked) state.selectedIds.add(id); else state.selectedIds.delete(id);
  syncPlanFromSelection(); renderClients(); refreshPlaceDistances();
});
$("clearSelectionBtn").addEventListener("click",()=>{state.selectedIds.clear();state.plan=[];state.manualAddedIds.clear();state.candidates=[];state.chosenCandidateIds.clear();state.placeDistances.clear();renderAll();});
$("findNearbyBtn").addEventListener("click",findNearbyClients);
$("nearbyResults").addEventListener("change",event=>{
  const id=event.target.dataset.candidateId; if(!id) return;
  if(event.target.checked) state.chosenCandidateIds.add(id); else state.chosenCandidateIds.delete(id);
  renderNearbyResults();
});
$("addChosenBtn").addEventListener("click",addSelectedToPlan);
$("clearResultsBtn").addEventListener("click",()=>$("nearbyPanel").classList.add("hidden"));
$("planList").addEventListener("click",event=>{
  const id=event.target.dataset.removeStop; if(!id) return;
  state.plan=state.plan.filter(p=>p.id!==id); state.selectedIds.delete(id); state.manualAddedIds.delete(id); renderAll(); refreshPlaceDistances();
});
$("categoryFilters").addEventListener("click",event=>{
  const button=event.target.closest("[data-category]"); if(!button) return;
  state.activeCategory=button.dataset.category;
  document.querySelectorAll(".filter-chip").forEach(el=>el.classList.toggle("active",el===button));
  renderPlaces();
});
$("exportPlanBtn").addEventListener("click",exportPlan);
$("importPlanInput").addEventListener("change",event=>importPlan(event.target.files?.[0]));
$("openGoogleMapsOrderedBtn").addEventListener("click",openGoogleMapsOrdered);
$("openGoogleMapsOptimizedBtn").addEventListener("click",openGoogleMapsOptimized);
$("sendOrderedBtn").addEventListener("click",()=>openPrevision("selection-order"));
$("sendOptimizedBtn").addEventListener("click",()=>openPrevision("optimized"));
$("refreshBtn").addEventListener("click",async()=>{
  const userA=appRutasAuth.currentUser, userM=memoriaAuth.currentUser;
  if(!userA && !userM) return;
  if(userA){try{const snap=await getDocs(query(collection(appRutasDb,"clientes"),where("userId","==",userA.uid)));state.clients=snap.docs.map(d=>normalizeClient(d.data(),d.id));setSource("rutas",true,`${state.clients.length} clientes cargados`);}catch(e){setSource("rutas",false,explainFirestoreError(e));}}
  if(userM){try{const ok=await getDoc(doc(memoriaDb,"authorizedUsers",userM.uid));if(!ok.exists())throw new Error("Esta cuenta no está autorizada en Memoria de Viajes.");const snap=await getDocs(collection(memoriaDb,"users",userM.uid,"places"));state.places=snap.docs.map(d=>normalizePlace(d.data(),d.id));setSource("memoria",true,`${state.places.length} lugares cargados`);}catch(e){setSource("memoria",false,explainFirestoreError(e));}}
  renderAll();
  refreshPlaceDistances();
});

const todayLocal = new Date();
$("routeDate").value = `${todayLocal.getFullYear()}-${String(todayLocal.getMonth()+1).padStart(2,"0")}-${String(todayLocal.getDate()).padStart(2,"0")}`;
renderAll();
