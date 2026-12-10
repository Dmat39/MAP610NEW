import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  PiChartBar, PiPath, PiSiren, PiPencilSimpleLine, PiArrowClockwise, PiNavigationArrow, PiWhatsappLogo,
  PiCheckCircle, PiXCircle, PiStack, PiCrosshair, PiTrash, PiFloppyDisk, PiShieldCheck, PiWarning,
  PiFootprints, PiSecurityCamera, PiEye, PiMegaphone, PiSpeakerHigh, PiSpeakerSlash, PiCopy, PiUsersThree,
  PiBellRinging, PiMapPin, PiCaretDown, PiCaretUp, PiCheck, PiListBullets, PiBellSimple, PiKeyboard, PiFileText, PiFire, PiNotebook,
  PiMapTrifold, PiIdentificationCard, PiPolygon, PiTimer, PiProhibit, PiCarProfile, PiWifiSlash, PiCaretRight, PiSlidersHorizontal,
} from 'react-icons/pi';
import FichaMovil from './FichaMovil';
import RutasIA from './RutasIA';
import { MovilesTurno, PanelMovil } from './MapaEnVivo';
import Reproductor from './Reproductor';
import InformeTurno from './InformeTurno';
import FotosDespacho from './FotosDespacho';
import PrecisionIA from './PrecisionIA';
import { Buscador, TarjetaUnidad, TableroUnidades, PanelAlertas, AyudaAtajos } from './Operador';
import { claveUnidad, estadoParada, ALERTAS_CON_SONIDO, MOTIVO_RECHAZO } from './unidades';
import { COLOR, ESTADOS } from '../mapa/estados';
import {
  IconoAPie, IconoCamara, IconoCategoria, IconoVehiculo, IconoSirena,
  SimboloAPie, SimboloCamara, SimboloMovil, SimboloZona,
} from '../mapa/simbolos';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import MapaDespacho from './MapaDespacho';
import * as api from '../../services/patrullajeService';
import {
  TURNOS, fmtKm, fmtMin, fmtHora, hoyLima, textoWhatsApp, estadoDespacho, ORIGEN_LLEGADA, PRIORIDAD, ESTADO_INCIDENCIA,
  RESULTADOS_CIERRE, RESULTADOS_CANCELACION, textoResultado, fmtCrono, segDesde, distanciaM,
} from './util';
import { leerConfigSonido, guardarConfigSonido, sonar } from './sonido';
import './CentroDespacho.css';

const POLL_MS = 10000;
// Novedades de la unidad (en camino, llegó) se quitan solas; el cierre desde la app queda hasta marcarlo visto.
const NOVEDAD_MS = 3 * 60 * 1000;
// Avisos: una incidencia urgente cuenta como "sin despachar" solo durante sus primeros minutos (las más viejas
// ya las atendió el flujo normal aunque no pasaran por SIVECAM) y se muestran como máximo estas.
const URGENTE_MIN = 30;
const MAX_AVISOS_URGENTES = 5;
const nuevoGrupo = () => (crypto.randomUUID ? crypto.randomUUID() : `g-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
// Límite de atraso de un despacho: lo que configuró el operador (minutos) o 1.5 veces el tiempo estimado, lo que sea mayor
const limiteAtraso = (d, cfg) => Math.max((cfg.limite_min || 10) * 60, Math.round((d.eta_s ?? 0) * 1.5));

// Capas que se muestran al entrar a cada pestaña. Luego el operador puede prender o apagar las que quiera.
const CAPAS_POR_TAB = {
  mapa:     { jurisdicciones: true,  moviles: true, offline: false, zonas: false, rutas: true,  incidencias: false },
  resumen:  { jurisdicciones: true,  moviles: true, offline: false, zonas: true,  rutas: false, incidencias: false },
  rutas:    { jurisdicciones: true,  moviles: true, offline: false, zonas: false, rutas: true,  incidencias: false },
  despacho: { jurisdicciones: true,  moviles: true, offline: false, zonas: false, rutas: false, incidencias: false },
  unidades: { jurisdicciones: true,  moviles: true, offline: true,  zonas: false, rutas: false, incidencias: false },
  alertas:  { jurisdicciones: true,  moviles: true, offline: false, zonas: false, rutas: true,  incidencias: false },
  manual:   { jurisdicciones: true,  moviles: true, offline: false, zonas: true,  rutas: false, incidencias: false },
};
const ALERTAS_POLL_MS = 30000;
// Vistas de la barra superior (como la presentación) y pestañas del panel lateral de "Incidencias"
const VISTA_POR_TECLA = { 1: 'mapa', 2: 'ficha', 3: 'rutas', 4: 'incidencias', 5: 'reportes' };
const TABS_PANEL = ['despacho', 'unidades', 'alertas', 'rutas', 'manual'];
const HORAS_CALOR_INC = [[6, '6 h'], [24, '24 h'], [72, '72 h'], [168, '7 días'], [360, '15 días'], [720, '30 días'], [2160, '3 meses'], [4320, '6 meses'], [8760, '1 año']];
const TURNOS_CALOR = [['', 'Todo el día'], ['MANANA', 'Mañana (6-14)'], ['TARDE', 'Tarde (14-22)'], ['NOCHE', 'Noche (22-6)']];


const CentroDespacho = () => {
  const { user, hasModuleAccess, hasModuleOp } = useAuth();
  const { dark } = useTheme();
  const isSuper = user?.role?.toUpperCase() === 'SUPERADMIN';
  const puede = useMemo(() => ({
    patrullaje: isSuper || hasModuleAccess('patrullaje'),
    despacho: isSuper || hasModuleAccess('despacho'),
    manual: isSuper || hasModuleAccess('rutas-manuales'),
    generar: isSuper || hasModuleOp('patrullaje', 'create'),
    anular: isSuper || hasModuleOp('patrullaje', 'edit'),
    asignar: isSuper || hasModuleOp('despacho', 'create'),
    cerrar: isSuper || hasModuleOp('despacho', 'edit'),
    crearManual: isSuper || hasModuleOp('rutas-manuales', 'create'),
  }), [isSuper, hasModuleAccess, hasModuleOp]);

  const [vista, setVista] = useState('mapa');
  const [verTurnos, setVerTurnos] = useState(false);
  const [verLeyenda, setVerLeyenda] = useState(leerLeyenda);
  // Paneles del mapa en vivo que el operador oculta para ver más mapa (se recuerda por equipo)
  const [ocultos, setOcultos] = useState(() => { try { return JSON.parse(localStorage.getItem('cdp.ocultos')) ?? {}; } catch { return {}; } });
  const alternarPanel = (k, valor) => setOcultos((o) => {
    const n = { ...o, [k]: valor ?? !o[k] };
    try { localStorage.setItem('cdp.ocultos', JSON.stringify(n)); } catch { /* sin almacenamiento */ }
    return n;
  });
  // El mapa cambia de ancho al ocultar o mostrar un panel: Leaflet se reajusta con el evento resize
  useEffect(() => { const t = setTimeout(() => window.dispatchEvent(new Event('resize')), 60); return () => clearTimeout(t); }, [ocultos.izq, ocultos.der]);
  const alternarLeyenda = () => setVerLeyenda((v) => { try { localStorage.setItem('cdp.leyenda', v ? '0' : '1'); } catch { /* sin almacenamiento */ } return !v; });
  const [tab, setTab] = useState('despacho');
  const [fichaIssi, setFichaIssi] = useState(null);
  const [calorInc, setCalorInc] = useState({ ver: false, horas: 72, turno: '', puntos: [], usadas: null });
  const [cfgRutas, setCfgRutas] = useState(null);
  const [movilPreferida, setMovilPreferida] = useState(null); // móvil elegida en el mapa en vivo para el próximo despacho
  const [estado, setEstado] = useState(null);
  const [moviles, setMoviles] = useState([]);
  const [zonas, setZonas] = useState([]);
  const [planes, setPlanes] = useState([]);
  const [incidencias, setIncidencias] = useState([]);
  const [horasInc, setHorasInc] = useState(3);
  const [despachos, setDespachos] = useState([]);
  const [metricas, setMetricas] = useState(null);
  const [cobertura, setCobertura] = useState(null);
  const [turno, setTurno] = useState(null);
  const [fecha, setFecha] = useState(hoyLima());
  const [paradas, setParadas] = useState(6);
  const [permanencia, setPermanencia] = useState(10); // minutos que la móvil debe quedarse en cada parada
  const novedadesVistas = useRef(null);  // alertas de novedad en parada ya avisadas
  const [elegidasRuta, setElegidasRuta] = useState(() => new Set()); // móviles que harán ruta inteligente (las elige el operador)
  const [planSel, setPlanSel] = useState(null);
  const [planHover, setPlanHover] = useState(null); // ruta bajo el cursor (en el mapa o en la lista)
  const [punto, setPunto] = useState(null);           // { lat, lng, incidencia? }
  const [sugerencia, setSugerencia] = useState(null);
  const [modoMapa, setModoMapa] = useState('ninguno');  // ninguno | punto | manual
  const [borrador, setBorrador] = useState([]);
  const [manual, setManual] = useState({ issi: '', titulo: '', ordenado_por: '', documento: '', notas: '', optimizar_orden: true });
  const [capas, setCapas] = useState(CAPAS_POR_TAB.mapa);
  const [jurGeo, setJurGeo] = useState(null);
  const [verMas, setVerMas] = useState({ moviles: false, aPie: false, camaras: false });
  const [ocupado, setOcupado] = useState('');
  const [aviso, setAviso] = useState(null);
  const [encuadre, setEncuadre] = useState(null);
  const [ahora, setAhora] = useState(Date.now());            // reloj de los cronómetros (1 s)
  const [sonido, setSonido] = useState(leerConfigSonido);    // { activo, limite_min }
  const [cierre, setCierre] = useState(null);                // { id, cancelar, resultado, notas }
  const [tipos, setTipos] = useState(null);                  // prioridad por tipo (se carga al abrir el panel)
  const [verTipos, setVerTipos] = useState(false);
  // Fase 3: vista de operador
  const [aPie, setAPie] = useState([]);                      // radios portátiles y bodycams (se carga cuando hace falta)
  const [cargandoAPie, setCargandoAPie] = useState(false);
  const [unidadSel, setUnidadSel] = useState(null);          // 'MOVIL:issi' | 'RADIO:issi' | 'BODYCAM:codigo'
  const [recorrido, setRecorrido] = useState(null);          // { key, codigo, puntos }
  const [alertas, setAlertas] = useState({ activas: [], historial: [] });
  const [puntoBusqueda, setPuntoBusqueda] = useState(null);  // { lat, lng, nombre } (dirección encontrada)
  const [verAtajos, setVerAtajos] = useState(false);
  const buscadorRef = useRef(null);
  // Fase 4: supervisión y reportes
  const [repro, setRepro] = useState(null);              // unidad en reproducción { tipo, id, codigo }
  const [reproEstado, setReproEstado] = useState(null);  // posición actual y cola; lo entrega el reproductor
  const [calor, setCalor] = useState(null);              // cobertura real del turno (mapa de calor) o null
  const [verCalor, setVerCalor] = useState(false);
  const [verInforme, setVerInforme] = useState(false);
  const [bitacora, setBitacora] = useState(null);        // { rows } de las últimas 24 h
  const [bitacoraFiltro, setBitacoraFiltro] = useState('');
  const [bitacoraGrupo, setBitacoraGrupo] = useState(null); // grupo de despacho con su bitácora abierta
  const avisoTimer = useRef(null);
  const incVistas = useRef(null);      // ids de incidencias ya vistas (para sonar solo con las nuevas)
  const atrasoAvisado = useRef(new Set());
  const despPrevios = useRef(null);       // último estado conocido de cada despacho (para ver qué cambió)
  const [novedades, setNovedades] = useState([]);

  const avisar = useCallback((texto, tipo = 'ok') => {
    setAviso({ texto, tipo });
    clearTimeout(avisoTimer.current);
    avisoTimer.current = setTimeout(() => setAviso(null), 6000);
  }, []);

  const cambiarSonido = (parte) => {
    setSonido((s) => { const n = { ...s, ...parte }; guardarConfigSonido(n); return n; });
  };

  // ─── Carga de datos ───────────────────────────────────────────────────────
  const cargarEstado = useCallback(async () => {
    try {
      const e = await api.obtenerEstado();
      setEstado(e);
      setTurno((t) => t ?? e.turno_actual.shift);
      setFecha((f) => f ?? e.turno_actual.fecha);
    } catch (e) { avisar(e.message, 'error'); }
  }, [avisar]);

  const cargarMoviles = useCallback(async () => {
    try { setMoviles(await api.obtenerMoviles()); } catch { /* reintenta en el siguiente ciclo */ }
  }, []);

  const cargarDespachos = useCallback(async () => {
    if (!puede.despacho) return;
    try {
      const [d, m] = await Promise.all([api.obtenerDespachos(24), api.obtenerMetricasDespacho(168)]);
      setDespachos(d);
      setMetricas(m);
    } catch { /* idem */ }
  }, [puede.despacho]);

  const cargarPlanes = useCallback(async () => {
    if (!turno) return;
    try { setPlanes(await api.obtenerPlanes(fecha, turno)); } catch (e) { avisar(e.message, 'error'); }
  }, [fecha, turno, avisar]);

  const cargarZonas = useCallback(async () => {
    if (!turno) return;
    try { setZonas((await api.obtenerZonasRiesgo(turno, 5)).rows ?? []); } catch (e) { avisar(e.message, 'error'); }
  }, [turno, avisar]);

  const cargarIncidencias = useCallback(async () => {
    if (!puede.despacho) return;
    try { setIncidencias((await api.obtenerIncidencias(horasInc)).rows ?? []); } catch (e) { avisar(e.message, 'error'); }
  }, [horasInc, puede.despacho, avisar]);

  useEffect(() => { cargarEstado(); cargarMoviles(); cargarDespachos(); }, [cargarEstado, cargarMoviles, cargarDespachos]);
  useEffect(() => { api.obtenerJurisdicciones().then(setJurGeo).catch(() => {}); }, []);
  useEffect(() => { cargarPlanes(); cargarZonas(); }, [cargarPlanes, cargarZonas]);
  // Si la ruta elegida ya no está (se reemplazó o anuló), se vuelven a ver todas
  useEffect(() => {
    if (planSel && !planes.some((p) => p.id === planSel)) setPlanSel(null);
  }, [planes, planSel]);
  // Rutas del turno: paradas hechas (las marca el celular al pasar) y rutas nuevas o anuladas desde otra pantalla
  useEffect(() => {
    if (!turno) return undefined;
    const t = setInterval(() => { api.obtenerPlanes(fecha, turno).then(setPlanes).catch(() => {}); }, 30000); // sin aviso si falla: reintenta
    return () => clearInterval(t);
  }, [fecha, turno]);
  // Las zonas se recalculan con cada delito nuevo que llega al motor: se refrescan cada 2 min
  useEffect(() => {
    const t = setInterval(cargarZonas, 120000);
    return () => clearInterval(t);
  }, [cargarZonas]);
  useEffect(() => { cargarIncidencias(); }, [cargarIncidencias]);
  useEffect(() => {
    const t = setInterval(() => { cargarMoviles(); cargarDespachos(); cargarIncidencias(); }, POLL_MS);
    return () => clearInterval(t);
  }, [cargarMoviles, cargarDespachos, cargarIncidencias]);

  // A pie (cientos de radios y bodycams): solo cuando el tablero o el buscador lo piden; luego cada minuto
  const aPieCargado = useRef(false);
  const cargandoAPieRef = useRef(false);
  const cargarAPie = useCallback(async () => {
    if (cargandoAPieRef.current) return;
    cargandoAPieRef.current = true;
    setCargandoAPie(true);
    try { setAPie(await api.obtenerAPie()); aPieCargado.current = true; } catch { /* siguiente ciclo */ } finally { cargandoAPieRef.current = false; setCargandoAPie(false); }
  }, []);
  useEffect(() => {
    const t = setInterval(() => { if (aPieCargado.current) cargarAPie(); }, 60000);
    return () => clearInterval(t);
  }, [cargarAPie]);

  const cargarAlertas = useCallback(async () => {
    try { setAlertas(await api.obtenerAlertas(24)); } catch { /* siguiente ciclo */ }
  }, []);
  useEffect(() => {
    cargarAlertas();
    const t = setInterval(cargarAlertas, ALERTAS_POLL_MS);
    return () => clearInterval(t);
  }, [cargarAlertas]);

  // Reloj de los cronómetros: solo corre mientras hay despachos abiertos
  const hayAbiertos = despachos.some((d) => d.status === 'ASIGNADO' || d.status === 'EN_LUGAR') || vista === 'rutas' || (vista === 'mapa' && !!unidadSel);
  useEffect(() => {
    if (!hayAbiertos) return undefined;
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hayAbiertos]);

  // Incidencias urgentes sin despachar (recientes) para el panel de avisos
  const urgentes = incidencias.filter((i) => i.prioridad === 'ALTA' && i.estado === 'PENDIENTE' && segDesde(i.registrado, ahora) <= URGENTE_MIN * 60);

  // Sonido: incidencia nueva de prioridad alta. No suena con las que ya estaban al abrir la pantalla
  // (la primera carga solo las registra) ni con las viejas que aparecen al ampliar "Últimas".
  useEffect(() => {
    if (!incVistas.current) {
      if (!incidencias.length) return; // todavía no cargó
      incVistas.current = new Set(incidencias.map((i) => i.id));
      return;
    }
    const nuevas = incidencias.filter((i) =>
      i.prioridad === 'ALTA' && i.estado === 'PENDIENTE' && !incVistas.current.has(i.id) && segDesde(i.registrado) <= URGENTE_MIN * 60);
    incVistas.current = new Set(incidencias.map((i) => i.id));
    if (!nuevas.length) return;
    sonar('alta');
    avisar(`Incidencia urgente: ${nuevas[0].corto} (${nuevas[0].codigo}${nuevas[0].jurisdiccion ? `, ${nuevas[0].jurisdiccion}` : ''})${nuevas.length > 1 ? ` y ${nuevas.length - 1} más` : ''}.`, 'alerta');
  }, [incidencias, avisar]);

  // Lo que reporta la unidad (novedad en parada, pide apoyo, reporte, no puede atender, sin respuesta): suena y avisa (solo las nuevas)
  useEffect(() => {
    const nov = alertas.activas.filter((a) => ALERTAS_CON_SONIDO.includes(a.type));
    if (!novedadesVistas.current) { novedadesVistas.current = new Set(nov.map((a) => a.id)); return; }
    const nuevas = nov.filter((a) => !novedadesVistas.current.has(a.id));
    nuevas.forEach((a) => novedadesVistas.current.add(a.id));
    if (!nuevas.length) return;
    const urgente = nuevas.find((a) => ['APOYO', 'RECHAZO_DESPACHO', 'SIN_RESPUESTA'].includes(a.type)) ?? nuevas[0];
    sonar(['APOYO', 'RECHAZO_DESPACHO', 'NOVEDAD_PARADA'].includes(urgente.type) ? 'alta' : 'atraso');
    avisar(urgente.message, 'alerta');
    if (nuevas.some((a) => a.type === 'NOVEDAD_PARADA')) cargarPlanes();
    if (nuevas.some((a) => a.type === 'RECHAZO_DESPACHO')) cargarDespachos();
  }, [alertas, avisar, cargarPlanes, cargarDespachos]);

  // Mapa de calor de incidencias DELICTIVAS (6 h a 7 días): se carga al prenderlo y cada 2 min
  const cargarCalorInc = useCallback(async (horas, turno) => {
    try {
      const r = await api.obtenerCalorIncidencias(horas, turno);
      setCalorInc((c) => ({ ...c, puntos: r.rows.map((x) => [x.lat, x.lng]), usadas: r.horas }));
      if (r.horas < r.pedidas) avisar(`El motor predictivo entrega hasta ${r.horas} h y sin filtro de turno: reinícialo para usar períodos largos.`, 'alerta');
    } catch (e) { avisar(e.message, 'error'); }
  }, [avisar]);
  useEffect(() => {
    if (!calorInc.ver) return undefined;
    cargarCalorInc(calorInc.horas, calorInc.turno);
    const t = setInterval(() => cargarCalorInc(calorInc.horas, calorInc.turno), 120000);
    return () => clearInterval(t);
  }, [calorInc.ver, calorInc.horas, calorInc.turno, cargarCalorInc]);
  // Configuración del motor de rutas (para la cuenta del próximo recálculo)
  const cargarCfgRutas = useCallback(() => { api.obtenerConfigRutas().then(setCfgRutas).catch(() => {}); }, []);
  useEffect(() => { cargarCfgRutas(); }, [cargarCfgRutas, vista]);

  // Sonido: despacho que pasó el límite sin llegar (una sola vez por despacho)
  const atrasados = despachos.filter((d) => d.status === 'ASIGNADO' && segDesde(d.assigned_at, ahora) > limiteAtraso(d, sonido));
  useEffect(() => {
    const nuevos = atrasados.filter((d) => !atrasoAvisado.current.has(d.id));
    if (!nuevos.length) return;
    nuevos.forEach((d) => atrasoAvisado.current.add(d.id));
    sonar('atraso');
  }, [atrasados]);

  // Lo que hizo la unidad desde la app o detectó el GPS: confirmó en camino, llegó, cerró.
  // Se compara con la carga anterior; en la primera carga solo se registra el estado.
  useEffect(() => {
    if (!despachos.length && !despPrevios.current) return;
    const previos = despPrevios.current;
    despPrevios.current = new Map(despachos.map((d) => [d.id, d]));
    if (!previos) return;
    const nuevas = [];
    for (const d of despachos) {
      const p = previos.get(d.id);
      if (!p) continue;
      const lugar = d.incident_code ?? 'el punto marcado';
      if (!p.en_route_at && d.en_route_at && d.status === 'ASIGNADO') {
        nuevas.push({ key: `e-${d.id}`, id: d.id, tipo: 'encamino', lat: d.lat, lng: d.lng,
          texto: `${d.unit_code} aceptó y va en camino a ${lugar}`,
          sub: `Lo confirmó desde la app${d.accepted_at ? ` en ${fmtCrono(segDesde(d.assigned_at, new Date(d.accepted_at).getTime()))}` : ''}.` });
      }
      if (!p.no_response_at && d.no_response_at && d.status === 'ASIGNADO' && !d.en_route_at) {
        nuevas.push({ key: `s-${d.id}`, id: d.id, tipo: 'sinrespuesta', lat: d.lat, lng: d.lng,
          texto: `${d.unit_code} no respondió en 15 s a ${lugar}`, sub: 'Llámalo por radio o reasigna la emergencia.' });
      }
      if (p.status === 'ASIGNADO' && d.result === 'RECHAZADO') {
        nuevas.push({ key: `r-${d.id}`, id: d.id, tipo: 'rechazo', fija: true, lat: d.lat, lng: d.lng, despacho: d,
          texto: `${d.unit_code} no puede atender ${lugar}`,
          sub: `${MOTIVO_RECHAZO[d.reject_reason] ?? d.reject_reason}${d.reject_note ? `: ${d.reject_note}` : ''}. Reasigna la emergencia.` });
      }
      if (p.status === 'ASIGNADO' && d.status === 'EN_LUGAR') {
        nuevas.push({ key: `l-${d.id}`, id: d.id, tipo: 'llegada', lat: d.lat, lng: d.lng,
          texto: `${d.unit_code} llegó a ${lugar}`, sub: `Llegada ${ORIGEN_LLEGADA[d.arrival_source] ?? 'registrada'}${(d.respuesta_s ?? null) !== null ? `, en ${fmtCrono(d.respuesta_s)}` : ''}.` });
      }
      if ((p.status === 'ASIGNADO' || p.status === 'EN_LUGAR') && d.status === 'CERRADO' && d.closed_source === 'APP') {
        nuevas.push({ key: `c-${d.id}`, id: d.id, tipo: 'cierre', fija: true, lat: d.lat, lng: d.lng,
          texto: `${d.unit_code} terminó y cerró ${lugar}`,
          sub: `${textoResultado(d.result)}${d.notes ? `: ${d.notes.split(' | ').pop()}` : ''}. La unidad quedó libre.` });
      }
    }
    if (!nuevas.length) return;
    const at = Date.now();
    setNovedades((ns) => [...nuevas.map((n) => ({ ...n, at })), ...ns.filter((n) => !nuevas.some((x) => x.key === n.key))].slice(0, 12));
    const cierre = nuevas.find((n) => n.tipo === 'cierre');
    const malo = nuevas.find((n) => n.tipo === 'rechazo' || n.tipo === 'sinrespuesta');
    sonar(malo ? 'alta' : cierre ? 'cierre' : 'unidad');
    avisar(malo ? `${malo.texto}. ${malo.sub}` : cierre ? `${cierre.texto}. ${cierre.sub}` : nuevas[0].texto, malo ? 'alerta' : 'ok');
  }, [despachos, avisar]);

  // Las novedades que no son cierres se van solas después de unos minutos
  useEffect(() => {
    setNovedades((ns) => (ns.some((n) => !n.fija && ahora - n.at > NOVEDAD_MS) ? ns.filter((n) => n.fija || ahora - n.at <= NOVEDAD_MS) : ns));
  }, [ahora]);
  const quitarNovedad = (key) => setNovedades((ns) => ns.filter((n) => n.key !== key));
  const recientes = useMemo(() => new Set(novedades.map((n) => n.id)), [novedades]);

  // ─── Acciones ─────────────────────────────────────────────────────────────
  const generar = async () => {
    setOcupado('generar');
    try {
      const issis = [...elegidasRuta].filter((i) => enLinea.some((m) => m.issi === i));
      if (!issis.length) { avisar('Elige al menos una móvil para la ruta inteligente.', 'error'); return; }
      const r = await api.generarRutas({ turno, fecha, paradas_por_movil: paradas, permanencia_min: permanencia, issis });
      const sinRuta = issis.length - r.planes.length;
      avisar(`Ruta inteligente para ${r.planes.length} ${r.planes.length === 1 ? 'móvil' : 'móviles'}, cada una en su jurisdicción. Ya la ven en el celular.`
        + `${sinRuta > 0 ? ` ${sinRuta} no recibieron ruta (tienen ruta manual o no hay zonas en su jurisdicción).` : ''}`, sinRuta > 0 ? 'alerta' : 'ok');
      setElegidasRuta(new Set());
      setCobertura(null);
      await cargarPlanes();
      // Mostrar en el mapa lo que se acaba de generar: capa de rutas encendida, la ruta nueva resaltada y encuadrada
      setCapas((c) => ({ ...c, rutas: true }));
      setPlanSel(r.planes.length === 1 ? r.planes[0].id : null);
      const puntos = r.planes.flatMap((p) => [...(Array.isArray(p.route) ? p.route : []), ...p.stops.map((s) => [s.lat, s.lng])]);
      if (puntos.length) setEncuadre(puntos);
    } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  };

  const verificarTodo = async (desdeTurno) => {
    setOcupado('verificar');
    try {
      const r = await api.verificarTurno(fecha, turno, desdeTurno);
      setCobertura({ ...r, desdeTurno });
      await cargarPlanes();
    } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  };

  const verificarUno = async (id) => {
    setOcupado(`v-${id}`);
    try {
      const r = await api.verificarRuta(id, false);
      avisar(`${r.plan.unit_code}: ${r.visitadas}/${r.paradas} paradas visitadas (${r.puntos_gps} reportes GPS desde que se creó la ruta).`);
      await cargarPlanes();
    } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  };

  const anular = async (id) => {
    if (!window.confirm('¿Anular esta ruta?')) return;
    try { await api.anularRuta(id); setPlanSel(null); await cargarPlanes(); } catch (e) { avisar(e.message, 'error'); }
  };

  // Cambiar de pestaña aplica sus capas por defecto (solo al cambiar, no si ya estaba en ella)
  // Las pestañas del panel lateral viven en la vista "Incidencias"
  const cambiarTab = (key) => {
    if (TABS_PANEL.includes(key) && vista !== 'incidencias') setVista('incidencias');
    if (key === tab && vista === 'incidencias') return;
    if (key !== tab) setModoMapa('ninguno'); // al cambiar de pestaña se deja de marcar en el mapa
    setTab(key);
    if (CAPAS_POR_TAB[key]) setCapas(CAPAS_POR_TAB[key]);
  };
  const cambiarVista = (v) => {
    if (v === vista) return;
    setModoMapa('ninguno');
    setVista(v);
    if (v === 'mapa') setCapas(CAPAS_POR_TAB.mapa);
    if (v === 'incidencias') setCapas(CAPAS_POR_TAB[tab] ?? CAPAS_POR_TAB.despacho);
  };
  const abrirFicha = (issi) => { if (issi) setFichaIssi(issi); cambiarVista('ficha'); };
  const verEnMapa = (issi) => {
    cambiarVista('mapa');
    const m = issi ? moviles.find((x) => x.issi === issi) : null;
    if (m) seleccionarUnidad(m);
  };
  // "Despachar a incidencia" desde el panel de la móvil: si ya hay una emergencia abierta la envía; si no, abre Incidencias
  const despacharMovil = (m) => {
    if (punto) { asignar({ issi: m.issi, id: m.issi, codigo: m.codigo, ocupada: !!m.despacho_abierto }, 'MOVIL'); return; }
    setMovilPreferida({ issi: m.issi, codigo: m.codigo });
    cambiarTab('despacho');
    avisar(`Elige la incidencia (o marca el punto) y envía ${m.codigo} con el botón de arriba.`, 'alerta');
  };

  // p: { lat, lng, incidencia?, group_id?, referencia?, enviados? }. Todas las unidades enviadas desde esta
  // tarjeta comparten group_id (refuerzos incluidos).
  const elegirPunto = async (p) => {
    const inc = p.incidencia;
    const punto0 = { ...p, group_id: p.group_id ?? (inc ? `inc-${inc.id}` : nuevoGrupo()), enviados: p.enviados ?? [] };
    setPunto(punto0);
    setModoMapa((m) => (m === 'punto' ? 'ninguno' : m)); // ya hay punto: la cruz no debe quedar activa
    setSugerencia(null);
    setCierre(null);
    setVerMas({ moviles: false, aPie: false, camaras: false });
    cambiarTab('despacho');
    setEncuadre([[p.lat, p.lng]]);
    setOcupado('sugerir');
    try { setSugerencia(await api.sugerirMoviles(p.lat, p.lng)); } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  };

  // Pedir refuerzo: misma emergencia (mismo grupo), vuelve a sugerir con las unidades que quedan libres
  const pedirRefuerzo = (d, unidades) => elegirPunto({
    lat: d.lat, lng: d.lng, group_id: d.group_id, referencia: d.reference ?? '',
    incidencia: d.incident_id
      ? { id: d.incident_id, codigo: d.incident_code, tipo: d.incident_type, corto: d.incident_corto, prioridad: d.priority, registrado: d.incident_registered_at }
      : null,
    enviados: unidades.map((u) => ({ codigo: u.unit_code, tipo: u.resource_type, id: u.unit_issi })),
  });

  // La unidad no pudo atender: se vuelve a abrir la emergencia (mismo grupo) para enviar otra
  const reasignar = (nv) => {
    const d = nv.despacho ?? despachos.find((x) => x.id === nv.id);
    if (!d) return;
    setNovedades((ns) => ns.filter((n) => n.key !== nv.key));
    pedirRefuerzo(d, []);
  };

  // tipoRecurso: 'MOVIL' (radio fija del vehículo), 'RADIO' (portátil) o 'BODYCAM'
  const asignar = async (r, tipoRecurso = 'MOVIL') => {
    if (!punto) return;
    const inc = punto.incidencia;
    const rid = tipoRecurso === 'MOVIL' ? r.issi : r.id;
    setOcupado(`a-${tipoRecurso}-${rid}`);
    try {
      await api.asignarMovil({
        tipo: tipoRecurso, issi: rid, lat: punto.lat, lng: punto.lng,
        incident_id: inc ? String(inc.id) : undefined,
        incident_code: inc?.codigo, incident_type: inc?.tipo,
        incident_registered_at: inc?.registrado || undefined,
        prioridad: inc?.prioridad || undefined,
        group_id: punto.group_id,
        referencia: punto.referencia || undefined,
        rank: r.rank, eta_s: r.duration_s, distance_m: r.distance_m,
        forzar: r.ocupada || undefined,
      });
      const primero = !punto.enviados.length;
      avisar(`${r.codigo} enviado${inc ? ` a ${inc.codigo}` : ''}${primero ? '. Puedes enviar más unidades o pulsar Listo.' : ' como refuerzo.'}`);
      // La tarjeta sigue abierta para enviar más unidades a la misma emergencia
      setPunto((p) => (p ? { ...p, enviados: [...p.enviados, { codigo: r.codigo, tipo: tipoRecurso, id: rid }] } : p));
      await Promise.all([cargarDespachos(), cargarMoviles(), cargarIncidencias()]);
    } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  };

  const accionDespacho = async (fn, id, body) => {
    try { await fn(id, body); await Promise.all([cargarDespachos(), cargarMoviles(), cargarIncidencias()]); } catch (e) { avisar(e.message, 'error'); }
  };

  const confirmarCierre = async () => {
    if (!cierre) return;
    setOcupado(`c-${cierre.id}`);
    const body = { resultado: cierre.resultado, notas: cierre.notas?.trim() || undefined };
    await accionDespacho(cierre.cancelar ? api.cancelarDespacho : api.cerrarDespacho, cierre.id, body);
    setCierre(null);
    setOcupado('');
  };

  const cargarTipos = async () => {
    try { setTipos((await api.obtenerTiposIncidencia()).map((t) => ({ ...t, corto_guardado: t.corto }))); } catch (e) { avisar(e.message, 'error'); }
  };
  const guardarTipo = async (t, cambios) => {
    try {
      await api.guardarTipoIncidencia({ tipo: t.tipo, corto: t.corto, prioridad: t.prioridad, categoria: t.categoria, ...cambios });
      setTipos((lista) => lista.map((x) => (x.tipo === t.tipo ? { ...x, ...cambios, corto_guardado: cambios.corto ?? x.corto_guardado, configurado: true } : x)));
      cargarIncidencias();
    } catch (e) { avisar(e.message, 'error'); }
  };

  const copiar = async (texto) => {
    try { await navigator.clipboard.writeText(texto); avisar(`Copiado: ${texto}`); } catch { avisar('No se pudo copiar', 'error'); }
  };

  // ─── Fase 3: unidades, recorrido, fuera de servicio, alertas, atajos ─────
  const seleccionarUnidad = (u, centrar = true) => {
    const key = claveUnidad(u);
    setUnidadSel(key);
    if (recorrido && recorrido.key !== key) setRecorrido(null);
    if (centrar && (u.lat ?? null) !== null) setEncuadre([[u.lat, u.lng]]);
  };

  const verRecorrido = async (u) => {
    const key = claveUnidad(u);
    if (recorrido?.key === key) { setRecorrido(null); return; }
    setOcupado(`rec-${key}`);
    try {
      const puntos = await api.obtenerRecorrido(u.tipo, u.id, 2);
      if (!puntos.length) avisar(`${u.codigo} no tiene posiciones en las últimas 2 h.`, 'alerta');
      else {
        setRecorrido({ key, codigo: u.codigo, puntos });
        setEncuadre(puntos.map((p) => [p.lat, p.lng]));
      }
    } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  };

  const cambiarServicio = async (u, fuera, motivo) => {
    try {
      await api.marcarServicio(u.tipo, u.id, { fuera_servicio: fuera, motivo: motivo || undefined });
      avisar(fuera ? `${u.codigo} marcada fuera de servicio${motivo ? ` (${motivo})` : ''}. No se sugerirá ni recibirá ruta.` : `${u.codigo} vuelve al servicio.`);
      await Promise.all([cargarMoviles(), aPieCargado.current ? cargarAPie() : null]);
    } catch (e) { avisar(e.message, 'error'); }
  };

  const enviarUnidadSel = (u) => {
    if (!punto) { avisar('Primero elige una incidencia o marca el punto de la emergencia; luego "Enviar" desde la tarjeta.', 'alerta'); cambiarTab('despacho'); setModoMapa('punto'); return; }
    asignar({ issi: u.id, id: u.id, codigo: u.codigo, ocupada: !!u.despacho_abierto }, u.tipo);
  };

  const atenderAlerta = async (a) => {
    try { await api.atenderAlerta(a.id); await cargarAlertas(); } catch (e) { avisar(e.message, 'error'); }
  };
  const verAlerta = (a) => {
    const u = a.unit_issi ? [...moviles, ...aPie].find((x) => x.tipo === (a.resource_type ?? 'MOVIL') && x.id === a.unit_issi) : null;
    if (u) seleccionarUnidad(u);
    else if ((a.lat ?? null) !== null) setEncuadre([[a.lat, a.lng]]);
    else if (a.jurisdiction) {
      const f = (jurGeo?.features ?? []).find((x) => x.properties?.nombre === a.jurisdiction);
      const coords = f?.geometry?.coordinates?.flat(f.geometry.type === 'MultiPolygon' ? 2 : 1) ?? [];
      if (coords.length) setEncuadre(coords.map(([lng, lat]) => [lat, lng]));
    }
  };

  const elegirDireccion = (d) => {
    setPuntoBusqueda(d);
    setEncuadre([[d.lat, d.lng]]);
  };

  // ─── Fase 4: mapa de calor, reproducción, bitácora, paradas con nombre ───
  const cargarCalor = async () => {
    setOcupado('calor');
    try {
      const c = await api.obtenerCobertura(fecha, turno);
      setCalor(c);
      setVerCalor(true);
      setCapas((x) => ({ ...x, zonas: true }));
      if (!c.moviles.length) avisar('Este turno no tiene rutas con móviles: el mapa de calor sale vacío.', 'alerta');
      else if (c.moviles.every((m) => !m.puntos.length)) avisar('Las móviles con ruta no tienen posiciones GPS en el turno todavía.', 'alerta');
    } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  };
  const abrirReproduccion = (u) => { setRepro({ tipo: u.tipo, id: u.id, codigo: u.codigo }); setRecorrido(null); };
  const cargarBitacora = async () => {
    try { setBitacora(await api.obtenerBitacora(24)); } catch (e) { avisar(e.message, 'error'); }
  };
  // Nombre de la parada: la zona de riesgo cercana o, si no hay, la dirección aproximada (OpenStreetMap)
  const nombrarParada = async (idx, lat, lng) => {
    const zona = zonas.map((z) => ({ z, d: distanciaM(lat, lng, z.lat, z.lon) })).filter((x) => x.d <= 150).sort((a, b) => a.d - b.d)[0]?.z;
    let nombre = zona ? `Zona de riesgo ${zona.nivel}${zona.jurisdiccion ? `, ${zona.jurisdiccion}` : ''}` : null;
    if (!nombre) { try { nombre = await api.direccionDe(lat, lng); } catch { nombre = null; } }
    if (nombre) setBorrador((b) => b.map((x, k) => (k === idx && !x.motivo ? { ...x, motivo: nombre } : x)));
  };

  // Atajos de teclado (no actúan mientras se escribe en un campo). Leen el estado actual por una ref.
  const atajosRef = useRef(null);
  const cambiarVistaRef = useRef(null);
  cambiarVistaRef.current = cambiarVista;
  atajosRef.current = { punto, sugerencia, despachos, incidencias, puede, modoMapa, unidadSel, verAtajos, cierre };
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const s = atajosRef.current;
      const k = e.key;
      if (k === '?') { setVerAtajos((v) => !v); e.preventDefault(); return; }
      if (k === 'Escape') {
        if (s.verAtajos) setVerAtajos(false);
        else if (s.cierre) setCierre(null);
        else if (s.modoMapa !== 'ninguno') setModoMapa('ninguno');
        else if (s.unidadSel) { setUnidadSel(null); setRecorrido(null); }
        else if (s.punto) { setPunto(null); setSugerencia(null); setModoMapa('ninguno'); }
        else setPuntoBusqueda(null);
        return;
      }
      if (k === '/') { e.preventDefault(); buscadorRef.current?.focus(); return; }
      if (VISTA_POR_TECLA[k]) { cambiarVistaRef.current(VISTA_POR_TECLA[k]); return; }
      const key = k.toLowerCase();
      if (key === 'n') { cambiarTab('despacho'); setModoMapa('punto'); return; }
      if (key === 'e') {
        const r = s.sugerencia?.ranking?.find((x) => !x.ocupada);
        if (s.punto && r && s.puede.asignar) asignar(r, 'MOVIL');
        else avisar('Para "E" primero debe haber una emergencia con móviles sugeridas.', 'alerta');
        return;
      }
      if (key === 'l' || key === 'c') {
        const activos = s.despachos
          .filter((d) => (key === 'l' ? d.status === 'ASIGNADO' : d.status === 'ASIGNADO' || d.status === 'EN_LUGAR'))
          .sort((a, b) => new Date(a.assigned_at) - new Date(b.assigned_at));
        const d = activos[0];
        if (!d || !s.puede.cerrar) { avisar(key === 'l' ? 'No hay despachos en camino.' : 'No hay despachos abiertos.', 'alerta'); return; }
        cambiarTab('despacho');
        if (key === 'l') accionDespacho(api.marcarLlegada, d.id);
        else setCierre({ id: d.id, cancelar: false, resultado: 'ATENDIDO', notas: '' });
        return;
      }
      if (k === 'ArrowDown' || k === 'ArrowUp' || key === 'j' || key === 'k') {
        const pendientes = s.incidencias.filter((i) => !i.estado || i.estado === 'PENDIENTE');
        if (!pendientes.length) return;
        e.preventDefault();
        const actual = pendientes.findIndex((i) => s.punto?.incidencia && String(i.id) === String(s.punto.incidencia.id));
        const paso = k === 'ArrowDown' || key === 'j' ? 1 : -1;
        const sig = pendientes[(actual + paso + pendientes.length) % pendientes.length];
        elegirPunto({ lat: sig.lat, lng: sig.lon, incidencia: sig });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // Las funciones leen el estado por atajosRef; se registra una sola vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const guardarManual = async () => {
    if (!manual.issi || !manual.titulo.trim() || !manual.ordenado_por.trim() || !borrador.length) {
      avisar('Completa móvil, título, quién ordena y al menos una parada en el mapa.', 'error');
      return;
    }
    if (borrador.some((b) => !b.motivo.trim())) {
      avisar('Cada parada necesita un nombre o motivo (se completa solo con la dirección o la zona de riesgo; puedes cambiarlo).', 'error');
      return;
    }
    setOcupado('manual');
    try {
      const r = await api.crearRutaManual({
        ...manual, turno, fecha,
        documento: manual.documento || undefined, notas: manual.notas || undefined,
        paradas: borrador.map((b) => ({ lat: b.lat, lng: b.lng, motivo: b.motivo.trim(), permanencia_min: Number(b.permanencia_min) || 10 })),
      });
      avisar(`Ruta manual creada para ${r.unit_code}. Reemplaza su ruta del turno.`);
      setBorrador([]);
      setModoMapa('ninguno');
      setManual((m) => ({ ...m, titulo: '', documento: '', notas: '' }));
      await cargarPlanes();
    } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  };

  const onMapClick = (ll) => {
    if (modoMapa === 'punto') {
      setModoMapa('ninguno');
      elegirPunto({ lat: ll.lat, lng: ll.lng });
    } else if (modoMapa === 'manual') {
      const idx = borrador.length;
      setBorrador((b) => [...b, { lat: ll.lat, lng: ll.lng, motivo: '', permanencia_min: 10 }]);
      nombrarParada(idx, ll.lat, ll.lng);
    }
  };

  const seleccionarPlan = (id) => {
    setPlanSel((s) => (s === id ? null : id));
    const p = planes.find((x) => x.id === id);
    if (p && planSel !== id) setEncuadre([...(p.route ?? []), ...p.stops.map((s) => [s.lat, s.lng])]);
  };

  if (!puede.patrullaje && !puede.despacho && !puede.manual) return <Navigate to="/" replace />;

  const enLinea = moviles.filter((m) => m.en_linea);
  // Jurisdicciones (polígonos) donde no hay ninguna móvil con GPS en línea
  const jurConMovil = new Set(enLinea.map((m) => m.jurisdiccion?.id));
  const sinMovil = (jurGeo?.features ?? [])
    .filter((f) => !jurConMovil.has(f.properties?.jurisdiccion_id))
    .map((f) => f.properties?.nombre);
  // Rutas agrupadas por jurisdicción
  const gruposPlanes = Object.entries(
    planes.reduce((acc, p) => {
      const k = p.jurisdiction ?? 'Sin jurisdicción';
      (acc[k] ??= []).push(p);
      return acc;
    }, {}),
  ).sort(([a], [b]) => a.localeCompare(b));

  const renderPlan = (p) => {
    const visitadas = p.stops.filter((s) => s.completed_at || s.visited_at).length;
    const verificada = p.stops.some((s) => s.checked_at || s.completed_at || s.arrived_at);
    const abierto = planSel === p.id;
    return (
      <div key={p.id} className={`cdp-plan${abierto ? ' abierto' : ''}`}>
        <button className="cdp-plan-head" onClick={() => seleccionarPlan(p.id)}
          onMouseEnter={() => setPlanHover(p.id)} onMouseLeave={() => setPlanHover(null)}>
          <span className="cdp-veh"><IconoVehiculo subtipo={p.unit_type} size={14} /></span>
          <span className="cdp-plan-nombre">
            <b>{p.unit_code}</b>
            <small>{p.source === 'MANUAL' ? `Manual, ordenada por ${p.ordered_by}` : 'Ruta inteligente'}</small>
          </span>
          <span className="cdp-plan-meta">
            {verificada
              ? <b className={visitadas ? 'ok-txt' : ''}>{visitadas}/{p.stops.length} <span className="cdp-pct">{Math.round((100 * visitadas) / p.stops.length)}%</span></b>
              : `${p.stops.length} paradas`}
            <small>{fmtKm(p.distance_m)}</small>
          </span>
        </button>
        {abierto && (
          <div className="cdp-plan-body">
            {p.source === 'MANUAL' && (
              <p className="cdp-orden"><PiShieldCheck size={14} /> {p.ordered_by}{p.order_ref ? `, ${p.order_ref}` : ''}{p.notes ? `. ${p.notes}` : ''}</p>
            )}
            <ol className="cdp-stops">
              {p.stops.map((s) => (
                <li key={s.id} className={estadoParada(s)?.clase ?? ''}>
                  <span className="cdp-stop-n">{s.order}</span>
                  <div>
                    {estadoParada(s) && (
                      <div className={`cdp-stop-estado ${estadoParada(s).clase}`}>
                        {estadoParada(s).texto}
                        {s.completed_at ? ` a las ${fmtHora(s.completed_at)}, permaneció ${Math.round((s.dwell_s ?? 0) / 60)} de ${s.dwell_min} min`
                          : s.arrived_at && !s.visited_at ? ` desde las ${fmtHora(s.arrived_at)} (${s.dwell_min} min de permanencia)` : ''}
                      </div>
                    )}
                    <div>{s.reason || 'Parada'}</div>
                    <small>
                      {s.dwell_min} min de permanencia
                      {!s.completed_at && s.checked_at && (s.visited_at
                        ? `. Visitada a las ${fmtHora(s.visited_at)}, permaneció ${Math.round((s.dwell_s ?? 0) / 60)} de ${s.dwell_min} min${(s.dwell_s ?? 0) / 60 >= s.dwell_min ? ' (cumplida)' : ' (menos de lo planificado)'}`
                        : `. No visitada${(s.min_dist_m ?? null) !== null ? `, lo más cerca que pasó: ${fmtKm(s.min_dist_m)}` : ''}`)}
                    </small>
                  </div>
                </li>
              ))}
            </ol>
            <div className="cdp-row">
              <button className="cdp-btn" disabled={!!ocupado} onClick={() => verificarUno(p.id)}>
                <PiCheckCircle size={15} /> {ocupado === `v-${p.id}` ? 'Verificando' : 'Verificar cumplimiento'}
              </button>
              {(p.source === 'AUTO' ? puede.anular : puede.crearManual || puede.anular) && (
                <button className="cdp-btn peligro" onClick={() => anular(p.id)}><PiXCircle size={15} /> Anular</button>
              )}
            </div>
            {p.model_version && <small className="cdp-muted">{p.model_version}</small>}
          </div>
        )}
      </div>
    );
  };

  const abiertos = despachos.filter((d) => d.status === 'ASIGNADO' || d.status === 'EN_LUGAR');
  // Despachos agrupados por emergencia (group_id): los grupos con alguna unidad activa van primero
  const gruposDespacho = Object.values(
    despachos.reduce((acc, d) => {
      const k = d.group_id ?? d.id;
      (acc[k] ??= { id: k, unidades: [], activo: false }).unidades.push(d);
      if (d.status === 'ASIGNADO' || d.status === 'EN_LUGAR') acc[k].activo = true;
      return acc;
    }, {}),
  )
    .map((g) => ({ ...g, unidades: g.unidades.sort((a, b) => new Date(a.assigned_at) - new Date(b.assigned_at)) }))
    .sort((a, b) => Number(b.activo) - Number(a.activo) || new Date(b.unidades.at(-1).assigned_at) - new Date(a.unidades.at(-1).assigned_at));
  const vistas = [
    { key: 'mapa', label: 'Mapa en vivo', icon: PiMapTrifold },
    { key: 'ficha', label: 'Ficha de móvil', icon: PiIdentificationCard },
    { key: 'rutas', label: 'Rutas inteligentes', icon: PiPath, show: puede.patrullaje || puede.manual },
    { key: 'incidencias', label: 'Incidencias', icon: PiSiren, contador: abiertos.length + urgentes.length },
    { key: 'reportes', label: 'Reportes', icon: PiChartBar, contador: alertas.activas.filter((a) => !a.acknowledged_at).length },
  ].filter((v) => v.show !== false);
  const generadorRutas = (
    <>
      <p className="cdp-muted">
        Cada móvil elegida recibe las zonas de riesgo delictivo de <b>su jurisdicción</b> (con los pesos del motor), en el orden más corto
        por calles, y la ve en la app. Si le asignas un despacho, el despacho manda y luego retoma la ruta.
      </p>
      <ElegirMovilesRuta moviles={enLinea} elegidas={elegidasRuta} setElegidas={setElegidasRuta} />
      <div className="cdp-row">
        <label className="cdp-inline">Paradas
          <select value={paradas} onChange={(e) => setParadas(Number(e.target.value))}>
            {[4, 5, 6, 7, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="cdp-inline" title="Minutos que la móvil debe quedarse en cada parada antes de reportar área despejada">Permanencia
          <select value={permanencia} onChange={(e) => setPermanencia(Number(e.target.value))}>
            {[3, 5, 10, 15, 20, 30, 45].map((n) => <option key={n} value={n}>{n} min</option>)}
          </select>
        </label>
      </div>
      <button className="cdp-btn primario ancho" disabled={!!ocupado || !elegidasRuta.size} onClick={generar}>
        <PiPath size={15} /> {ocupado === 'generar' ? 'Generando' : elegidasRuta.size ? `Generar ruta para ${elegidasRuta.size} ${elegidasRuta.size === 1 ? 'móvil' : 'móviles'}` : 'Elige las móviles'}
      </button>
    </>
  );
  const tabs = [
    { key: 'rutas', label: 'Rutas', icon: PiPath, show: puede.patrullaje || puede.manual || puede.despacho },
    { key: 'despacho', label: 'Despacho', icon: PiSiren, show: puede.despacho, contador: abiertos.length },
    { key: 'unidades', label: 'Unidades', icon: PiListBullets, show: true },
    { key: 'alertas', label: 'Alertas', icon: PiBellSimple, show: true, contador: alertas.activas.length },
    { key: 'manual', label: 'Ruta manual', icon: PiPencilSimpleLine, show: puede.manual },
  ].filter((t) => t.show);
  const camaras = sugerencia?.camaras?.rows ?? [];
  const despachoPorRecurso = new Map(abiertos.map((d) => [`${d.resource_type}:${d.unit_issi}`, d]));
  const unidadSelObj = unidadSel ? [...moviles, ...aPie].find((u) => claveUnidad(u) === unidadSel) ?? null : null;

  const actualizarTodo = () => { cargarEstado(); cargarMoviles(); cargarPlanes(); cargarZonas(); cargarIncidencias(); cargarDespachos(); cargarAlertas(); cargarCfgRutas(); if (aPieCargado.current) cargarAPie(); };
  const movilSel = vista === 'mapa' && unidadSelObj?.tipo === 'MOVIL' ? unidadSelObj : null;

  return (
    <div className="cdp-page cdx">
      <header className="cdx-top">
        <div className="cdx-marca">
          <span className="cdx-logo"><PiShieldCheck size={18} /></span>
          <div><b>Serenazgo SJL</b><small>Central de despacho de móviles</small></div>
        </div>
        <nav className="cdx-tabs" aria-label="Vistas">
          {vistas.map(({ key, label, icon, contador }) => (
            <button key={key} className={vista === key ? 'activo' : ''} onClick={() => cambiarVista(key)}>
              {createElement(icon, { size: 15 })} {label}
              {contador > 0 && <span className="cdp-contador">{contador}</span>}
            </button>
          ))}
        </nav>
        <div className="cdx-der">
          {(() => {
            // Turno en curso: solo se muestra. Para revisar rutas y reportes de otro turno se abre "Ver otro turno".
            const actual = estado?.turno_actual;
            const enCurso = !actual || (turno === actual.shift && fecha === actual.fecha);
            const t = TURNOS.find((x) => x.value === turno);
            const cambiarTurno = (nt, nf) => { setTurno(nt); setFecha(nf); setPlanSel(null); setCobertura(null); setCalor(null); setVerCalor(false); };
            return (
              <div className="cdx-turno-wrap">
                <button className={`cdx-turno${enCurso ? '' : ' pasado'}`} onClick={() => setVerTurnos((v) => !v)}
                  title={enCurso ? 'Turno en curso. Clic para revisar otro turno' : 'Estás viendo un turno anterior'}>
                  <i />
                  {enCurso ? `Turno ${t?.label.toLowerCase() ?? ''}` : `Viendo ${t?.label.toLowerCase() ?? ''} del ${fecha.split('-').reverse().slice(0, 2).join('/')}`}
                </button>
                {!enCurso && actual && <button className="cdp-link" onClick={() => { cambiarTurno(actual.shift, actual.fecha); setVerTurnos(false); }}>Volver al actual</button>}
                {verTurnos && (
                  <div className="cdx-turno-pop">
                    <b>Ver otro turno</b>
                    <small className="cdp-muted">Cambia las rutas y reportes que ves. El mapa en vivo siempre es de ahora.</small>
                    <input aria-label="Fecha" type="date" value={fecha} max={actual?.fecha} onChange={(e) => cambiarTurno(turno, e.target.value)} />
                    <div className="ria-chips">
                      {TURNOS.map((x) => <button key={x.value} className={turno === x.value ? 'on' : ''} onClick={() => cambiarTurno(x.value, fecha)}>{x.label}</button>)}
                    </div>
                    <button className="cdp-btn mini" onClick={() => setVerTurnos(false)}>Listo</button>
                  </div>
                )}
              </div>
            );
          })()}
          <button className="cdp-icon-btn" title="Atajos de teclado (?)" aria-label="Atajos de teclado" onClick={() => setVerAtajos((v) => !v)}><PiKeyboard size={17} /></button>
          <button className="cdp-icon-btn" title="Actualizar todo" aria-label="Actualizar todo" onClick={actualizarTodo}><PiArrowClockwise size={17} /></button>
        </div>
      </header>

      <div className={`cdx-main v-${vista}`}>
      {vista === 'mapa' && !ocultos.izq && (
        <MovilesTurno moviles={moviles} despachos={despachos} unidadSel={unidadSel} onSelect={(m) => { seleccionarUnidad(m); alternarPanel('der', false); }} onOcultar={() => alternarPanel('izq', true)} />
      )}
      {(vista === 'mapa' || vista === 'incidencias') && (
      <div className="cdp-mapwrap">
        <MapaDespacho
          moviles={moviles} zonas={zonas} planes={planes} incidencias={incidencias}
          despachos={despachos} sugerencia={sugerencia} punto={punto} borrador={borrador} capas={capas} jurisdicciones={jurGeo}
          planSeleccionado={planSel} planResaltado={planHover} onResaltarPlan={setPlanHover}
          onMapClick={onMapClick} onSelectPlan={seleccionarPlan}
          onSelectIncidencia={(i) => elegirPunto({ lat: i.lat, lng: i.lon, incidencia: i })}
          cursorCruz={modoMapa !== 'ninguno'} encuadre={encuadre} oscuro={dark}
          unidadSel={unidadSel} unidadSelObj={unidadSelObj} onSelectUnidad={(u) => seleccionarUnidad(u, false)}
          recorrido={recorrido} puntoBusqueda={puntoBusqueda}
          reproduccion={reproEstado} calor={verCalor ? calor : null}
          calorIncidencias={calorInc.ver ? calorInc.puntos : null}
        />
        {/* Una sola barra de capas (arriba). La leyenda se abre desde aquí y se muestra abajo. */}
        {/* Esquina izquierda: mostrar la lista de móviles (si está oculta) y la barra de capas */}
        <div className="cdx-esquina izq">
          {vista === 'mapa' && ocultos.izq && (
            <button className="cdx-ico" onClick={() => alternarPanel('izq', false)} title="Mostrar móviles en turno" aria-label="Mostrar móviles en turno"><PiListBullets size={16} /></button>
          )}
          <button className={`cdx-ico${ocultos.capas ? '' : ' on'}`} onClick={() => alternarPanel('capas')} title={ocultos.capas ? 'Mostrar capas' : 'Ocultar capas'} aria-label="Capas del mapa">
            <PiSlidersHorizontal size={16} />
          </button>
        </div>
        {vista === 'mapa' && ocultos.der && (
          <div className="cdx-esquina der">
            <button className="cdx-ico" onClick={() => alternarPanel('der', false)} title={movilSel ? `Mostrar ${movilSel.codigo}` : 'Mostrar avisos del turno'} aria-label="Mostrar panel derecho">
              <PiBellSimple size={16} />
              {alertas.activas.length > 0 && <span className="cdx-badge">{alertas.activas.length}</span>}
            </button>
          </div>
        )}
        {!ocultos.capas && <div className={`cdx-chips-mapa${vista === 'mapa' && ocultos.izq ? ' corrida' : ''}`}>
          {[
            ['moviles', 'Móviles', PiCarProfile], ['offline', 'Sin reporte', PiWifiSlash], ['rutas', 'Rutas', PiPath],
            ['zonas', 'Zonas de riesgo', PiWarning], ['incidencias', 'Incidencias', PiMapPin], ['jurisdicciones', 'Jurisdicciones', PiPolygon],
          ].map(([k, l, I]) => (
            <button key={k} className={capas[k] ? 'on' : ''} onClick={() => setCapas((c) => ({ ...c, [k]: !c[k] }))}>{createElement(I, { size: 14 })} {l}</button>
          ))}
          <button className={calorInc.ver ? 'on' : ''} onClick={() => setCalorInc((c) => ({ ...c, ver: !c.ver }))}><PiFire size={14} /> Calor de delitos</button>
          <button className={verLeyenda ? 'on' : ''} onClick={alternarLeyenda}><PiEye size={14} /> Leyenda</button>
        </div>}
        {calorInc.ver && (
          <div className="cdx-calor-ley">
            <span title="Solo incidencias delictivas: robos, hurtos, daños, extorsión, vida, secuestro, drogas y bandas">Delitos ·</span>
            <select value={calorInc.horas} onChange={(e) => setCalorInc((c) => ({ ...c, horas: Number(e.target.value) }))} aria-label="Ventana del mapa de calor">
              {HORAS_CALOR_INC.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
            </select>
            <select value={calorInc.turno} onChange={(e) => setCalorInc((c) => ({ ...c, turno: e.target.value }))} aria-label="Turno del mapa de calor">
              {TURNOS_CALOR.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <span className="cdx-grad"><small>Baja</small><i /><small>Alta</small></span>
            <small className="cdp-muted">{calorInc.puntos.length} {calorInc.puntos.length === 1 ? 'delito' : 'delitos'}{calorInc.usadas && calorInc.usadas < calorInc.horas ? ` (${calorInc.usadas} h)` : ''}</small>
          </div>
        )}
        {verLeyenda && <BarraMapa />}
        {modoMapa !== 'ninguno' && (
          <div className="cdp-banner">
            <PiCrosshair size={16} />
            {modoMapa === 'punto' ? 'Haz clic donde está la emergencia' : 'Haz clic en el mapa para agregar paradas'}
            <button onClick={() => setModoMapa('ninguno')}>Terminar</button>
          </div>
        )}
        {puntoBusqueda && modoMapa === 'ninguno' && (
          <div className="cdp-banner">
            <PiCrosshair size={16} />
            {puntoBusqueda.nombre.split(',').slice(0, 2).join(',')}
            {puede.asignar && <button onClick={() => { const p = puntoBusqueda; setPuntoBusqueda(null); elegirPunto({ lat: p.lat, lng: p.lng, referencia: p.nombre.split(',').slice(0, 3).join(',') }); }}>Despachar aquí</button>}
            <button onClick={() => setPuntoBusqueda(null)}>Quitar</button>
          </div>
        )}
        {aviso && <div className={`cdp-aviso ${aviso.tipo}`} role="status">{aviso.texto}</div>}
        {unidadSelObj && !movilSel && (
          <TarjetaUnidad
            u={unidadSelObj} despacho={despachoPorRecurso.get(unidadSel)} plan={unidadSelObj.tipo === 'MOVIL' ? planes.find((p) => p.unit_issi === unidadSelObj.issi) : null}
            puede={puede} hayPunto={!!punto} recorridoActivo={recorrido?.key === unidadSel} cargandoRecorrido={ocupado === `rec-${unidadSel}`}
            onEnviar={() => enviarUnidadSel(unidadSelObj)} onRecorrido={() => verRecorrido(unidadSelObj)} onReproducir={() => abrirReproduccion(unidadSelObj)}
            onServicio={(fuera, motivo) => cambiarServicio(unidadSelObj, fuera, motivo)}
            onCentrar={() => setEncuadre([[unidadSelObj.lat, unidadSelObj.lng]])}
            onCerrar={() => { setUnidadSel(null); setRecorrido(null); }}
            onVerDespacho={(d) => { cambiarTab('despacho'); setEncuadre([[d.lat, d.lng]]); }}
          />
        )}
        {verAtajos && <AyudaAtajos onCerrar={() => setVerAtajos(false)} />}
        {repro && (
          <Reproductor unidad={repro} fecha={fecha} turno={turno} avisar={avisar}
            onEstado={setReproEstado} onCerrar={() => { setRepro(null); setReproEstado(null); }} />
        )}
      </div>
      )}

      {vista === 'mapa' && !ocultos.der && (movilSel ? (
        <PanelMovil
          key={movilSel.issi} movil={movilSel} plan={planes.find((p) => p.unit_issi === movilSel.issi) ?? null}
          despacho={despachoPorRecurso.get(unidadSel)} cfgRecalculo={cfgRutas?.recalc_min ?? null} ahora={ahora} puede={puede} avisar={avisar}
          onCerrar={() => { setUnidadSel(null); setRecorrido(null); }}
          onFicha={() => abrirFicha(movilSel.issi)}
          onRutas={() => cambiarVista('rutas')}
          onDespachar={() => despacharMovil(movilSel)}
          onCambio={() => { cargarPlanes(); cargarMoviles(); }}
          onOcultar={() => alternarPanel('der', true)}
        />
      ) : (
        <aside className="mv-der">
          <div className="mv-der-head">
            <div><b>Avisos del turno</b><small className="cdp-muted mv-sub">Elige una móvil para ver su ficha</small></div>
            <button className="cdp-icon-btn" title="Ocultar panel" aria-label="Ocultar panel" onClick={() => alternarPanel('der', true)}><PiCaretRight size={14} /></button>
          </div>
          <PanelAvisos
            atrasados={atrasados} ahora={ahora} sonido={sonido} cambiarSonido={cambiarSonido} urgentes={urgentes}
            novedades={novedades} onVisto={quitarNovedad}
            onIncidencia={(i) => elegirPunto({ lat: i.lat, lng: i.lon, incidencia: i })}
            onDespacho={(d) => setEncuadre([[d.lat, d.lng]])} onReasignar={reasignar}
          />
          <PanelAlertas alertas={{ activas: alertas.activas, historial: [] }} ahora={ahora} puede={puede.cerrar || puede.anular} onAtender={atenderAlerta} onVer={verAlerta} compacto />
        </aside>
      ))}

      {vista === 'ficha' && (
        <FichaMovil moviles={moviles} issi={fichaIssi} setIssi={setFichaIssi} onVerEnMapa={verEnMapa} avisar={avisar} puedeEditar={puede.anular || puede.cerrar} oscuro={dark} />
      )}

      {vista === 'rutas' && (
        <RutasIA planes={planes} moviles={moviles} alertas={alertas.activas} zonas={zonas} puede={puede} avisar={avisar} ahora={ahora} oscuro={dark}
          onCambio={() => { cargarPlanes(); cargarCfgRutas(); }} generador={generadorRutas} onRutaManual={() => cambiarTab('manual')} />
      )}

      {vista === 'reportes' && (
        <div className="rp-page">
          <div className="rp-col">
            <Resumen
              estado={estado} enLinea={enLinea.length} metricas={metricas} planes={planes} zonas={zonas}
              cobertura={cobertura} turno={turno} ocupado={ocupado} onVerificar={verificarTodo} sinMovil={sinMovil}
              calor={calor} verCalor={verCalor} onCalor={() => { if (calor) setVerCalor((v) => !v); else cargarCalor(); }} onRecargarCalor={cargarCalor}
              onInforme={() => setVerInforme(true)}
              bitacora={bitacora} bitacoraFiltro={bitacoraFiltro} setBitacoraFiltro={setBitacoraFiltro} onBitacora={cargarBitacora}
            />
          </div>
          <div className="rp-col">
            <div className="fm-card"><h3>Alertas del turno</h3>
              <PanelAlertas alertas={alertas} ahora={ahora} puede={puede.cerrar || puede.anular} onAtender={atenderAlerta} onVer={(a) => { cambiarVista('mapa'); verAlerta(a); }} />
            </div>
            <PrecisionIA />
          </div>
        </div>
      )}

      {vista === 'incidencias' && (
      <aside className="cdp-panel">
        <Buscador
          moviles={moviles} aPie={aPie} incidencias={incidencias} inputRef={buscadorRef} buscarDireccion={api.buscarDireccion}
          onUnidad={(u) => seleccionarUnidad(u)}
          onIncidencia={(i) => elegirPunto({ lat: i.lat, lng: i.lon, incidencia: i })}
          onDireccion={elegirDireccion} onNecesitaAPie={cargarAPie}
        />

        <nav className="cdp-tabs">
          {tabs.map(({ key, label, icon: TabIcon, contador }) => (
            <button key={key} className={tab === key ? 'activo' : ''} onClick={() => cambiarTab(key)}>
              <TabIcon size={15} /> {label}
              {contador > 0 && <span className="cdp-contador">{contador}</span>}
            </button>
          ))}
        </nav>

        <div className="cdp-body">
          {tab === 'rutas' && (
            <section>
              {puede.generar && (
                <div className="cdp-card">
                  <h3>Rutas inteligentes del turno</h3>
                  <p className="cdp-muted">
                    Elige qué móviles harán ruta inteligente. Cada una recibe las zonas de riesgo delictivo de <b>su jurisdicción</b>,
                    en el orden más corto por calles, y la ve en el celular. Si le asignas un despacho, el despacho manda y luego retoma la ruta.
                  </p>
                  <ElegirMovilesRuta moviles={enLinea} elegidas={elegidasRuta} setElegidas={setElegidasRuta} />
                  <div className="cdp-row">
                    <label className="cdp-inline">Paradas por móvil
                      <select value={paradas} onChange={(e) => setParadas(Number(e.target.value))}>
                        {[4, 5, 6, 7, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </label>
                    <label className="cdp-inline" title="Minutos que la móvil debe quedarse en cada parada antes de reportar área despejada">Permanencia
                      <select value={permanencia} onChange={(e) => setPermanencia(Number(e.target.value))}>
                        {[3, 5, 10, 15, 20, 30, 45].map((n) => <option key={n} value={n}>{n} min</option>)}
                      </select>
                    </label>
                    <button className="cdp-btn primario" disabled={!!ocupado || !elegidasRuta.size} onClick={generar}>
                      <PiPath size={15} /> {ocupado === 'generar' ? 'Generando' : elegidasRuta.size ? `Generar ruta para ${elegidasRuta.size} ${elegidasRuta.size === 1 ? 'móvil' : 'móviles'}` : 'Elige las móviles'}
                    </button>
                  </div>
                </div>
              )}
              {sinMovil.length > 0 && (
                <div className="cdp-alerta">
                  <PiWarning size={16} />
                  <div>
                    <b>Sin móvil con GPS:</b> {sinMovil.join(', ')}.
                    <small>Sus zonas de riesgo quedan sin ruta.</small>
                  </div>
                </div>
              )}
              <div className="cdp-list-head">
                <span>{planes.length} rutas en {gruposPlanes.length} jurisdicciones</span>
                {planSel && <button className="cdp-link" onClick={() => setPlanSel(null)}>Ver todas</button>}
              </div>
              {!planes.length && <Vacio texto="Aún no hay rutas para este turno." />}
              {gruposPlanes.map(([jur, ps]) => (
                <div key={jur} className="cdp-grupo">
                  <div className="cdp-grupo-head">
                    <span>{jur}</span>
                    <small>
                      {ps.length} {ps.length === 1 ? 'móvil' : 'móviles'}, {ps.reduce((n, p) => n + p.stops.length, 0)} paradas
                      {(() => {
                        const ver = ps.flatMap((p) => p.stops).filter((s) => s.checked_at);
                        return ver.length ? `, ${Math.round((100 * ver.filter((s) => s.visited_at).length) / ver.length)}% cumplido` : '';
                      })()}
                    </small>
                  </div>
                  {ps.map(renderPlan)}
                </div>
              ))}
            </section>
          )}

          {tab === 'despacho' && (
            <section>
              {!punto && (
                <div className="cdp-card">
                  <h3>Nueva emergencia</h3>
                  <p className="cdp-muted">Elige una incidencia de la lista o del mapa, o marca el punto. El sistema sugiere y la torre decide.</p>
                  <div className="cdp-row">
                    <button className="cdp-btn" onClick={() => setModoMapa('punto')}><PiCrosshair size={15} /> Marcar en el mapa</button>
                    <label className="cdp-inline">Últimas
                      <select value={horasInc} onChange={(e) => setHorasInc(Number(e.target.value))}>
                        {[1, 3, 6, 12, 24].map((h) => <option key={h} value={h}>{h} h</option>)}
                      </select>
                    </label>
                  </div>
                </div>
              )}

              {punto && (
                <div className="cdp-emergencia">
                  <div className="cdp-emergencia-head">
                    <span className="cdp-emergencia-ico"><IconoSirena size={18} /></span>
                    <div>
                      <b title={punto.incidencia?.tipo}>
                        {punto.incidencia ? (punto.incidencia.corto || punto.incidencia.tipo) : 'Punto marcado en el mapa'}
                        {punto.incidencia?.prioridad && <ChipPrioridad p={punto.incidencia.prioridad} />}
                      </b>
                      <small>
                        {punto.incidencia
                          ? [punto.incidencia.codigo, punto.incidencia.jurisdiccion, punto.incidencia.registrado ? `registrada ${fmtHora(punto.incidencia.registrado)}` : null].filter(Boolean).join(', ')
                          : `${punto.lat.toFixed(5)}, ${punto.lng.toFixed(5)}${sugerencia?.jurisdiccion ? `, ${sugerencia.jurisdiccion.nombre}` : ''}`}
                      </small>
                    </div>
                    <button className="cdp-icon-btn" aria-label="Cerrar" onClick={() => { setPunto(null); setSugerencia(null); setModoMapa('ninguno'); }}><PiXCircle size={17} /></button>
                  </div>
                  <label className="cdp-field">Referencia para quien va (opcional)
                    <input value={punto.referencia ?? ''} onChange={(e) => setPunto((p) => ({ ...p, referencia: e.target.value }))} />
                  </label>
                  {punto.enviados.length > 0 && (
                    <div className="cdp-enviados">
                      {punto.enviados.map((u) => <b key={`${u.tipo}-${u.id}`}><PiCheck size={12} /> {u.codigo}</b>)}
                      <span>{punto.enviados.length === 1 ? 'en camino' : 'en camino'}. ¿Hace falta otra unidad?</span>
                      <button className="cdp-btn mini primario" onClick={() => { setPunto(null); setSugerencia(null); setModoMapa('ninguno'); }}>Listo</button>
                    </div>
                  )}

                  {movilPreferida && puede.asignar && !punto.enviados.some((u) => u.id === movilPreferida.issi) && (
                    <div className="cdx-preferida">
                      <span>Elegiste <b>{movilPreferida.codigo}</b> en el mapa en vivo.</span>
                      <button className="cdp-btn mini primario" disabled={!!ocupado}
                        onClick={() => { asignar({ issi: movilPreferida.issi, id: movilPreferida.issi, codigo: movilPreferida.codigo, ...(sugerencia?.ranking?.find((r) => r.issi === movilPreferida.issi) ?? {}) }, 'MOVIL'); setMovilPreferida(null); }}>
                        Enviar {movilPreferida.codigo}
                      </button>
                      <button className="cdp-link" onClick={() => setMovilPreferida(null)}>Quitar</button>
                    </div>
                  )}
                  {ocupado === 'sugerir' && <Cargando />}
                  {sugerencia && (
                    <>
                      <Bloque titulo="Móviles" icono={<IconoVehiculo subtipo="AUTOMOVIL" size={16} />} nota="tiempo en vehículo"
                        total={sugerencia.ranking.length} abierto={verMas.moviles} onToggle={() => setVerMas((v) => ({ ...v, moviles: !v.moviles }))}
                        vacio="No hay móviles con GPS en línea.">
                        {sugerencia.ranking.slice(0, verMas.moviles ? 8 : 3).map((r) => (
                          <FilaRecurso key={`m-${r.issi}`} r={r} destacado={r.rank === 1 && !punto.enviados.length}
                            enviada={punto.enviados.some((u) => u.tipo === 'MOVIL' && u.id === r.issi)}
                            icono={<SimboloMovil subtipo={r.tipo} estado={r.ocupada ? 'ocupada' : r.gps_viejo ? 'gps_viejo' : 'disponible'} />}
                            sub={r.razon || r.jurisdiccion} puede={puede.asignar} ocupado={ocupado}
                            ocupadoKey={`a-MOVIL-${r.issi}`} onAsignar={() => asignar(r, 'MOVIL')} />
                        ))}
                      </Bloque>

                      <Bloque titulo="A pie cerca" icono={<PiFootprints size={16} />} nota={`a menos de ${sugerencia.radio_a_pie_m} m`}
                        total={sugerencia.a_pie?.length ?? 0} abierto={verMas.aPie} onToggle={() => setVerMas((v) => ({ ...v, aPie: !v.aPie }))}
                        vacio="Nadie a pie cerca con GPS en línea.">
                        {(sugerencia.a_pie ?? []).slice(0, verMas.aPie ? 8 : 3).map((r) => (
                          <FilaRecurso key={`p-${r.tipo}-${r.id}`} r={r}
                            enviada={punto.enviados.some((u) => u.tipo === r.tipo && u.id === r.id)}
                            icono={<SimboloAPie tipo={r.tipo} estado={r.ocupada ? 'ocupada' : 'disponible'} size={24} />}
                            sub={r.acompanante ? `Radio y bodycam` : (r.tipo === 'BODYCAM' ? 'Bodycam' : 'Sereno con radio')}
                            puede={puede.asignar} ocupado={ocupado} ocupadoKey={`a-${r.tipo}-${r.id}`} onAsignar={() => asignar(r, r.tipo)} />
                        ))}
                      </Bloque>

                      <Bloque titulo="Cámaras" icono={<PiSecurityCamera size={16} />} nota={`a menos de ${sugerencia.camaras?.radio_m ?? 300} m`}
                        total={camaras.length} abierto={verMas.camaras} onToggle={() => setVerMas((v) => ({ ...v, camaras: !v.camaras }))}
                        vacio={sugerencia.camaras?.sin_permiso ? 'Tu rol no tiene acceso a las capas de cámaras.' : 'No hay cámaras cerca.'}>
                        {camaras.slice(0, verMas.camaras ? 8 : 3).map((c) => (
                          <div key={c.id} className="cdp-fila">
                            <SimboloCamara ve={!!c.ve_el_punto} size={24} />
                            <div className="cdp-fila-txt">
                              <b>{c.codigo}</b>
                              <small>{c.direccion}</small>
                            </div>
                            <div className="cdp-fila-eta">
                              {c.ve_el_punto ? <b className="ok-txt"><PiEye size={13} /> Ve el punto</b> : <b>{fmtKm(c.distancia_m)}</b>}
                              <small>{c.tipo === 'VECINAL' ? 'Vecinal' : c.modelo}{c.megafono ? ', megáfono' : ''}</small>
                            </div>
                            {c.megafono && <PiMegaphone size={14} className="cdp-muted" title="Tiene megáfono" />}
                            {puede.asignar && (
                              <button className="cdp-icon-btn" title="Alerta de cámara: lo que se vio aquí suma como punto caliente para las rutas" aria-label="Alerta de cámara"
                                onClick={async () => {
                                  const nota = window.prompt(`¿Qué se vio en la cámara ${c.codigo}?`);
                                  if (!nota?.trim()) return;
                                  try { await api.crearAlertaCamara({ lat: punto.lat, lng: punto.lng, camara: c.codigo, nota: nota.trim() }); avisar('Alerta de cámara registrada: las rutas inteligentes la tomarán como punto caliente.'); cargarAlertas(); } catch (e) { avisar(e.message, 'error'); }
                                }}>
                                <PiWarning size={14} />
                              </button>
                            )}
                            <button className="cdp-icon-btn" title="Copiar el código para buscarla en el visor de cámaras" aria-label="Copiar código" onClick={() => copiar(c.codigo)}>
                              <PiCopy size={14} />
                            </button>
                          </div>
                        ))}
                      </Bloque>
                      {sugerencia.ranking.some((r) => r.fuente === 'estimado') && <p className="cdp-muted">* Tiempo estimado, sin ruteo por calles.</p>}
                    </>
                  )}
                </div>
              )}

              <PanelAvisos
                atrasados={atrasados} ahora={ahora} sonido={sonido} cambiarSonido={cambiarSonido} urgentes={urgentes}
                novedades={novedades} onVisto={quitarNovedad}
                onIncidencia={(i) => elegirPunto({ lat: i.lat, lng: i.lon, incidencia: i })}
                onDespacho={(d) => setEncuadre([[d.lat, d.lng]])} onReasignar={reasignar}
              />

              <div className="cdp-list-head"><span>Despachos de las últimas 24 h ({gruposDespacho.length} {gruposDespacho.length === 1 ? 'emergencia' : 'emergencias'})</span></div>
              {!despachos.length && <Vacio texto="Todavía no hay despachos." />}
              {gruposDespacho.map(({ id, unidades, activo }) => {
                const d0 = unidades[0];
                const grupoAtrasado = unidades.some((u) => atrasados.includes(u));
                return (
                  <div key={id} className={`cdp-desp${activo ? '' : ' cerrado'}${grupoAtrasado ? ' atrasado' : ''}`}>
                    <div className="cdp-desp-head">
                      <span className="cdp-desp-ico sirena"><IconoSirena size={13} /></span>
                      <b title={d0.incident_type}>{d0.incident_code ?? 'Punto marcado'}</b>
                      {d0.incident_corto && <span className="cdp-muted">{d0.incident_corto}</span>}
                      {d0.priority && <ChipPrioridad p={d0.priority} />}
                      <span className="cdp-desp-acc">
                        <button className="cdp-icon-btn" title="Bitácora: quién hizo qué y cuándo" aria-label="Bitácora" onClick={() => { setBitacoraGrupo(bitacoraGrupo === id ? null : id); if (!bitacora) cargarBitacora(); }}>
                          <PiNotebook size={14} />
                        </button>
                        {activo && puede.asignar && (
                          <button className="cdp-btn mini" title="Enviar otra unidad a esta misma emergencia" onClick={() => pedirRefuerzo(d0, unidades)}>
                            <PiUsersThree size={13} /> Refuerzo
                          </button>
                        )}
                      </span>
                      <small>
                        {d0.incident_registered_at ? `Registrada ${fmtHora(d0.incident_registered_at)}, ` : ''}
                        despachada {fmtHora(d0.assigned_at)} por {d0.assigned_by ?? 'sin usuario'}{d0.reference ? `. Ref.: ${d0.reference}` : ''}
                      </small>
                    </div>
                    {unidades.map((d) => <Unidad key={d.id} d={d} ahora={ahora} sonido={sonido} puede={puede} cierre={cierre} setCierre={setCierre} reciente={recientes.has(d.id)}
                      confirmarCierre={confirmarCierre} ocupado={ocupado} onLlegada={() => accionDespacho(api.marcarLlegada, d.id)} />)}
                    {bitacoraGrupo === id && (
                      <BitacoraLista cargando={!bitacora} rows={(bitacora?.rows ?? []).filter((r) => (d0.incident_code
                        ? r.incidencia === d0.incident_code
                        : unidades.some((u) => u.unit_code === r.unidad) && new Date(r.fecha) >= new Date(new Date(d0.assigned_at).getTime() - 60000)))} />
                    )}
                  </div>
                );
              })}

              <div className="cdp-list-head"><span>Incidencias recientes ({incidencias.length})</span></div>
              {!incidencias.length && <Vacio texto={`Sin incidencias en las últimas ${horasInc} h.`} />}
              <div className="cdp-incs">
                {incidencias.slice(0, 60).map((i) => {
                  const pendiente = !i.estado || i.estado === 'PENDIENTE';
                  const est = ESTADO_INCIDENCIA[i.estado];
                  return (
                    <button key={i.id} className={`cdp-inc${i.prioridad === 'ALTA' && pendiente ? ' alta' : ''}${pendiente ? '' : ' atendida'}`}
                      title={`${i.tipo}${pendiente ? '' : `. ${est?.label}${i.unidades?.length ? `: ${i.unidades.join(', ')}` : ''}`}`}
                      onClick={() => elegirPunto({ lat: i.lat, lng: i.lon, incidencia: i, group_id: i.group_id ?? undefined })}>
                      <IconoCategoria categoria={i.categoria} size={15} className="cdp-inc-ico" />
                      <span>
                        <b>{i.corto || i.tipo}</b>
                        <small>
                          {i.codigo}{i.jurisdiccion ? `, ${i.jurisdiccion}` : ''}
                          {!pendiente && est && <span className="cdp-chip" style={{ '--c': est.color }}>{est.label}{i.unidades?.length ? `: ${i.unidades.join(', ')}` : ''}</span>}
                        </small>
                      </span>
                      <span className="cdp-inc-der">
                        <small className="cdp-inc-hora">{fmtHora(i.registrado)}</small>
                        {i.prioridad && <ChipPrioridad p={i.prioridad} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="cdp-card">
                <button className="cdp-toggle" onClick={() => { setVerTipos((v) => !v); if (!tipos) cargarTipos(); }} aria-expanded={verTipos}>
                  <h3>Prioridad por tipo de incidencia</h3>
                  {verTipos ? <PiCaretUp size={15} /> : <PiCaretDown size={15} />}
                </button>
                {verTipos && (
                  <>
                    <p className="cdp-muted">
                      La prioridad ordena las incidencias pendientes y decide cuáles suenan. El nombre corto es el que se ve en la lista y el mapa.
                      {!puede.cerrar && ' Tu rol solo puede verlas.'}
                    </p>
                    {!tipos && <Cargando />}
                    {tipos && (
                      <table className="cdp-tipos">
                        <tbody>
                          {tipos.map((t) => (
                            <tr key={t.tipo} className={t.configurado ? 'configurado' : ''}>
                              <td>
                                <input value={t.corto} maxLength={40} disabled={!puede.cerrar} aria-label={`Nombre corto de ${t.tipo}`}
                                  onChange={(e) => setTipos((l) => l.map((x) => (x.tipo === t.tipo ? { ...x, corto: e.target.value } : x)))}
                                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.corto_guardado) guardarTipo(t, { corto: v }); }} />
                                <p className="cdp-muted" title={t.tipo}>{t.tipo}</p>
                              </td>
                              <td>
                                <select value={t.prioridad} disabled={!puede.cerrar} aria-label={`Prioridad de ${t.tipo}`} style={{ '--c': PRIORIDAD[t.prioridad]?.color, color: 'var(--c)', fontWeight: 600 }}
                                  onChange={(e) => guardarTipo(t, { prioridad: e.target.value })}>
                                  {Object.entries(PRIORIDAD).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                                </select>
                              </td>
                              <td className="cdp-muted" title="Vistas en los últimos 3 días">{t.vistos || ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </>
                )}
              </div>
            </section>
          )}

          {tab === 'unidades' && (
            <TableroUnidades
              moviles={moviles} aPie={aPie} despachoPorRecurso={despachoPorRecurso} planes={planes} unidadSel={unidadSel}
              onSelect={(u) => seleccionarUnidad(u)} onNecesitaAPie={cargarAPie} cargandoAPie={cargandoAPie}
            />
          )}

          {tab === 'alertas' && (
            <PanelAlertas alertas={alertas} ahora={ahora} puede={puede.cerrar || puede.anular} onAtender={atenderAlerta} onVer={verAlerta} />
          )}

          {tab === 'manual' && (
            <section>
              <div className="cdp-card">
                <h3>Ruta por orden de autoridad</h3>
                <p className="cdp-muted">Reemplaza la ruta del turno de esa móvil. Queda registrado quién la ordenó.</p>
                <label className="cdp-field">Móvil
                  <select value={manual.issi} onChange={(e) => setManual((m) => ({ ...m, issi: e.target.value }))}>
                    <option value="">Elegir móvil</option>
                    {moviles.map((m) => (
                      <option key={m.issi} value={m.issi}>{m.codigo} ({m.subtipo}){m.en_linea ? '' : ', sin GPS'}</option>
                    ))}
                  </select>
                </label>
                <label className="cdp-field">Título
                  <input value={manual.titulo} maxLength={150} onChange={(e) => setManual((m) => ({ ...m, titulo: e.target.value }))} />
                  <small>Ej.: Operativo mercado Caja de Agua</small>
                </label>
                <label className="cdp-field">Ordenado por (cargo y nombre)
                  <input value={manual.ordenado_por} maxLength={150} onChange={(e) => setManual((m) => ({ ...m, ordenado_por: e.target.value }))} />
                  <small>Obligatorio. Ej.: Subgerente de Serenazgo</small>
                </label>
                <label className="cdp-field">Documento de sustento
                  <input value={manual.documento} maxLength={150} onChange={(e) => setManual((m) => ({ ...m, documento: e.target.value }))} />
                  <small>Ej.: Memorando N.° 123-2026</small>
                </label>
                <label className="cdp-field">Notas
                  <textarea rows={2} value={manual.notas} maxLength={1000} onChange={(e) => setManual((m) => ({ ...m, notas: e.target.value }))} />
                </label>
                <label className="cdp-check">
                  <input type="checkbox" checked={manual.optimizar_orden} onChange={(e) => setManual((m) => ({ ...m, optimizar_orden: e.target.checked }))} />
                  Optimizar el orden de visita
                </label>
              </div>

              <div className="cdp-list-head">
                <span>Paradas ({borrador.length})</span>
                <button className="cdp-link" onClick={() => setModoMapa(modoMapa === 'manual' ? 'ninguno' : 'manual')}>
                  {modoMapa === 'manual' ? 'Dejar de agregar' : 'Agregar en el mapa'}
                </button>
              </div>
              {!borrador.length && <Vacio texto='Pulsa "Agregar en el mapa" y haz clic en cada punto. El nombre se completa con la zona de riesgo o la dirección más cercana.' />}
              {borrador.map((b, i) => (
                <div key={i} className="cdp-parada">
                  <span className="cdp-stop-n">{i + 1}</span>
                  <input aria-label={`Nombre de la parada ${i + 1}`} placeholder="Nombre o motivo (obligatorio)" value={b.motivo} className={b.motivo.trim() ? '' : 'falta'} onChange={(e) => setBorrador((arr) => arr.map((x, k) => (k === i ? { ...x, motivo: e.target.value } : x)))} />
                  <input aria-label="Minutos de permanencia" type="number" min={1} max={240} value={b.permanencia_min} onChange={(e) => setBorrador((arr) => arr.map((x, k) => (k === i ? { ...x, permanencia_min: e.target.value } : x)))} />
                  <button className="cdp-icon-btn" aria-label="Quitar parada" onClick={() => setBorrador((arr) => arr.filter((_, k) => k !== i))}><PiTrash size={15} /></button>
                </div>
              ))}
              {puede.crearManual && (
                <button className="cdp-btn primario ancho" disabled={ocupado === 'manual'} onClick={guardarManual}>
                  <PiFloppyDisk size={16} /> {ocupado === 'manual' ? 'Guardando' : 'Guardar ruta'}
                </button>
              )}
            </section>
          )}
        </div>
      </aside>
      )}
      </div>
      {verInforme && <InformeTurno fecha={fecha} turno={turno} onCerrar={() => setVerInforme(false)} avisar={avisar} />}
    </div>
  );
};

// Bloque de recursos sugeridos: título, nota, 3 filas y "ver más".
const Bloque = ({ titulo, icono, nota, total, abierto, onToggle, vacio, children }) => (
  <div className="cdp-bloque">
    <div className="cdp-bloque-head">
      {icono}<b>{titulo}</b><small>{nota}</small>
    </div>
    {total ? children : <p className="cdp-empty">{vacio}</p>}
    {total > 3 && (
      <button className="cdp-link" onClick={onToggle}>{abierto ? 'Ver menos' : `Ver ${Math.min(total, 8) - 3} más`}</button>
    )}
  </div>
);

// Fila de un recurso sugerido: quién, en cuánto llega y por qué se sugiere. `enviada`: ya se mandó a esta emergencia.
const FilaRecurso = ({ r, icono, sub, puede, ocupado, ocupadoKey, onAsignar, destacado, enviada }) => (
  <div className={`cdp-fila${r.ocupada && !enviada ? ' ocupada' : ''}${destacado ? ' destacado' : ''}${enviada ? ' enviada' : ''}`}>
    {icono}
    <div className="cdp-fila-txt">
      <b>{r.codigo}</b>{r.ruta && <EtiquetaRuta ruta={r.ruta} />}
      <small className="cdp-fila-razon">{enviada ? 'Ya va a esta emergencia' : r.ocupada ? `Ya atiende otro despacho${r.gps_viejo ? ', posición vieja' : ''}` : sub}</small>
    </div>
    <div className="cdp-fila-eta">
      <b>{fmtMin(r.duration_s)}{r.fuente === 'estimado' ? '*' : ''}</b>
      <small>{fmtKm(r.distance_m)}</small>
    </div>
    {puede && (enviada
      ? <span className="ok-txt"><PiCheck size={14} /> Enviada</span>
      : (
        <button className={`cdp-btn mini${destacado ? ' primario' : ''}`} disabled={!!ocupado} onClick={onAsignar}>
          {ocupado === ocupadoKey ? 'Enviando' : 'Enviar'}
        </button>
      ))}
  </div>
);

/** "Ruta inteligente 2/6" o "Ruta manual 1/4": la móvil está haciendo una ruta de patrullaje en este turno. */
export const EtiquetaRuta = ({ ruta }) => (
  <span className={`cdp-ruta-tag ${ruta.tipo === 'MANUAL' ? 'manual' : 'inteligente'}`}
    title={`${ruta.titulo ?? 'Ruta del turno'}: ${ruta.hechas} de ${ruta.paradas} paradas hechas`}>
    <PiPath size={11} /> {ruta.tipo === 'MANUAL' ? 'Ruta manual' : 'Ruta inteligente'} {ruta.hechas}/{ruta.paradas}
  </span>
);

/** Lista de móviles en línea, por jurisdicción, para elegir cuáles harán ruta inteligente. */
const ElegirMovilesRuta = ({ moviles, elegidas, setElegidas }) => {
  const porJur = useMemo(() => {
    const m = new Map();
    for (const x of moviles) {
      const j = x.jurisdiccion?.nombre ?? 'Sin jurisdicción';
      m.set(j, [...(m.get(j) ?? []), x]);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [moviles]);
  const alternar = (issis, marcar) => setElegidas((s) => {
    const n = new Set(s);
    issis.forEach((i) => (marcar ? n.add(i) : n.delete(i)));
    return n;
  });
  if (!moviles.length) return <p className="cdp-muted">No hay móviles con GPS en línea para darles ruta.</p>;
  const elegibles = moviles.filter((m) => m.ruta?.tipo !== 'MANUAL');
  return (
    <div className="cdp-elegir-ruta">
      <div className="cdp-row">
        <b>{elegidas.size} de {moviles.length} móviles elegidas</b>
        <button className="cdp-link" onClick={() => alternar(elegibles.map((m) => m.issi), true)}>Todas</button>
        <button className="cdp-link" onClick={() => setElegidas(new Set())}>Ninguna</button>
      </div>
      {porJur.map(([jur, ms]) => (
        <div key={jur} className="cdp-elegir-jur">
          <label className="cdp-elegir-jur-head">
            <input type="checkbox" checked={ms.every((m) => elegidas.has(m.issi) || m.ruta?.tipo === 'MANUAL')}
              onChange={(e) => alternar(ms.filter((m) => m.ruta?.tipo !== 'MANUAL').map((m) => m.issi), e.target.checked)} />
            {jur}
          </label>
          <div className="cdp-elegir-moviles">
            {ms.map((m) => {
              const manual = m.ruta?.tipo === 'MANUAL';
              return (
                <label key={m.issi} className={`cdp-elegir-movil${elegidas.has(m.issi) ? ' sel' : ''}${manual ? ' bloqueada' : ''}`}
                  title={manual ? 'Tiene ruta manual (orden): la conserva' : m.despacho_abierto ? 'Está en un despacho: hará la ruta al terminarlo' : ''}>
                  <input type="checkbox" disabled={manual} checked={elegidas.has(m.issi)} onChange={(e) => alternar([m.issi], e.target.checked)} />
                  <span>{m.codigo}</span>
                  {m.ruta && <EtiquetaRuta ruta={m.ruta} />}
                  {m.despacho_abierto && <small className="cdp-muted">en despacho</small>}
                  {m.app && <small className="cdp-muted">app</small>}
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

const ChipPrioridad = ({ p }) => {
  const v = PRIORIDAD[p];
  return v ? <span className="cdp-chip" style={{ '--c': v.color }}>{v.label}</span> : null;
};

// Una unidad dentro de un grupo de despacho: estado, cronómetros por tramo, acciones y cierre con motivo.
const Unidad = ({ d, ahora, sonido, puede, cierre, setCierre, confirmarCierre, ocupado, onLlegada, reciente }) => {
  const st = estadoDespacho(d);
  const porApp = d.closed_source === 'APP';
  const activo = d.status === 'ASIGNADO' || d.status === 'EN_LUGAR';
  const enCamino = d.status === 'ASIGNADO' ? segDesde(d.assigned_at, ahora) : d.tramos?.despacho_a_llegada_s ?? d.respuesta_s;
  const enLugar = d.status === 'EN_LUGAR' ? segDesde(d.arrived_at, ahora) : d.tramos?.llegada_a_cierre_s;
  const atrasado = d.status === 'ASIGNADO' && enCamino > limiteAtraso(d, sonido);
  const abriendoCierre = cierre?.id === d.id;
  return (
    <div className={`cdp-unidad${reciente ? ' reciente' : ''}`}>
      <div className="cdp-unidad-head">
        <span className="cdp-desp-ico">
          {d.resource_type === 'MOVIL' ? <IconoVehiculo subtipo="AUTOMOVIL" size={14} /> : <IconoAPie tipo={d.resource_type} size={14} />}
        </span>
        <b>{d.unit_code}</b>
        <span className="cdp-chip" style={{ '--c': st.color }}>{st.label}</span>
        {d.status === 'ASIGNADO' && (
          <span className={`cdp-crono${atrasado ? ' atrasado' : ''}`} title={atrasado ? 'Pasó el límite sin llegar' : 'Tiempo desde que se despachó'}>
            {fmtCrono(enCamino)}{atrasado ? ' !' : ''}
          </span>
        )}
        {d.status === 'EN_LUGAR' && <span className="cdp-crono" title="Tiempo en el lugar">{fmtCrono(enLugar)}</span>}
      </div>
      <div className="cdp-tramos">
        {(d.tramos?.recepcion_a_despacho_s ?? null) !== null && <span>Recepción a despacho <b>{fmtCrono(d.tramos.recepcion_a_despacho_s)}</b></span>}
        {d.en_route_at && <span className="ok-txt" title="La unidad lo aceptó desde la app de la móvil">Aceptó y va en camino <b>{fmtCrono(segDesde(d.assigned_at, new Date(d.accepted_at ?? d.en_route_at).getTime()))}</b></span>}
        {d.status === 'ASIGNADO' && !d.en_route_at && d.movil_actual?.con_app && !d.no_response_at && (
          <span className="cdp-muted" title="La unidad tiene 15 s para aceptar en la app">
            <PiTimer size={12} /> Esperando que acepte {Math.max(0, 15 - segDesde(d.assigned_at, ahora)) > 0 ? `(${Math.max(0, 15 - segDesde(d.assigned_at, ahora))} s)` : ''}
          </span>
        )}
        {d.status === 'ASIGNADO' && !d.en_route_at && d.no_response_at && <span className="peligro-txt"><PiTimer size={12} /> No respondió en 15 s: llámalo o reasigna</span>}
        {d.result === 'RECHAZADO' && <span className="peligro-txt"><PiProhibit size={12} /> No pudo atender: {MOTIVO_RECHAZO[d.reject_reason] ?? d.reject_reason}{d.reject_note ? ` (${d.reject_note})` : ''}</span>}
        <span className={d.arrived_at ? 'ok-txt' : ''}>Despacho a llegada <b>{d.arrived_at ? fmtCrono(enCamino) : d.status === 'ASIGNADO' ? 'en curso' : '-'}</b>
          {d.arrived_at && d.arrival_source && <small> ({ORIGEN_LLEGADA[d.arrival_source]})</small>}</span>
        {(d.arrived_at || d.status === 'EN_LUGAR') && <span>En el lugar <b>{fmtCrono(enLugar)}</b></span>}
        {d.status === 'ASIGNADO' && d.ruta && <span>Le faltan <b>{fmtMin(d.ruta.duration_s)}</b> ({fmtKm(d.ruta.distance_m)} por calles)</span>}
        {d.status === 'ASIGNADO' && !d.ruta && (d.distancia_actual_m ?? null) !== null && <span>Está a <b>{fmtKm(d.distancia_actual_m)}</b></span>}
      </div>
      {!activo && (
        <div className={`cdp-resultado${porApp ? ' por-app' : ''}`}>
          {porApp && <PiCheckCircle size={14} />}
          <span>
            {porApp ? `La unidad cerró desde la app a las ${fmtHora(d.closed_at)}` : `${st.label} ${fmtHora(d.closed_at)}${d.closed_by ? ` por ${d.closed_by}` : ''}`}
            {d.result ? `: ${textoResultado(d.result)}` : ''}{d.notes ? `. ${d.notes}` : ''}
          </span>
        </div>
      )}
      {d.fotos > 0 && <FotosDespacho id={d.id} cantidad={d.fotos} titulo={`${d.unit_code} · ${d.incident_type || 'Despacho'}`} />}
      {activo && !abriendoCierre && (
        <div className="cdp-row">
          <a className="cdp-btn mini" href={d.enlaces.waze} target="_blank" rel="noreferrer"><PiNavigationArrow size={13} /> Waze</a>
          <a className="cdp-btn mini" href={textoWhatsApp(d)} target="_blank" rel="noreferrer"><PiWhatsappLogo size={13} /> WhatsApp</a>
          {puede.cerrar && d.status === 'ASIGNADO' && <button className="cdp-btn mini" onClick={onLlegada}>Llegó</button>}
          {puede.cerrar && <button className="cdp-btn mini" onClick={() => setCierre({ id: d.id, cancelar: false, resultado: 'ATENDIDO', notas: '' })}>Cerrar</button>}
          {puede.cerrar && <button className="cdp-btn mini peligro" onClick={() => setCierre({ id: d.id, cancelar: true, resultado: 'REASIGNADO', notas: '' })}>Cancelar</button>}
        </div>
      )}
      {abriendoCierre && (
        <div className="cdp-cierre">
          <select aria-label="Resultado" value={cierre.resultado} onChange={(e) => setCierre((c) => ({ ...c, resultado: e.target.value }))}>
            {(cierre.cancelar ? RESULTADOS_CANCELACION : RESULTADOS_CIERRE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input aria-label="Nota" placeholder="Nota corta (opcional)" maxLength={300} value={cierre.notas} onChange={(e) => setCierre((c) => ({ ...c, notas: e.target.value }))}
            onKeyDown={(e) => { if (e.key === 'Enter') confirmarCierre(); }} />
          <div className="cdp-row">
            <button className={`cdp-btn mini ${cierre.cancelar ? 'peligro' : 'primario'}`} disabled={ocupado === `c-${d.id}`} onClick={confirmarCierre}>
              {ocupado === `c-${d.id}` ? 'Guardando' : cierre.cancelar ? 'Confirmar cancelación' : 'Confirmar cierre'}
            </button>
            <button className="cdp-btn mini" onClick={() => setCierre(null)}>Volver</button>
          </div>
        </div>
      )}
    </div>
  );
};

// Avisos que no desaparecen: incidencias urgentes sin despachar y despachos que pasaron el límite sin llegar.
// El sonido (y el límite en minutos) se configura aquí y se recuerda por operador.
const ICONO_NOVEDAD = { encamino: PiNavigationArrow, llegada: PiMapPin, cierre: PiCheckCircle, sinrespuesta: PiTimer, rechazo: PiProhibit };
const PanelAvisos = ({ urgentes, atrasados, ahora, sonido, cambiarSonido, onIncidencia, onDespacho, novedades = [], onVisto, onReasignar }) => {
  const n = urgentes.length + atrasados.length + novedades.length;
  return (
    <div className={`cdp-avisos${n ? ' con-avisos' : ''}`}>
      <div className="cdp-avisos-head">
        <PiBellRinging size={15} /> Avisos {n > 0 && <span className="cdp-contador">{n}</span>}
        <label className="cdp-inline" title="Avisar cuando una unidad en camino pase este tiempo sin llegar (o 1.5 veces lo estimado, lo que sea mayor)">Atraso a los
          <select value={sonido.limite_min} onChange={(e) => cambiarSonido({ limite_min: Number(e.target.value) })}>
            {[5, 8, 10, 15, 20, 30].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
        <button className={`cdp-icon-btn${sonido.activo ? '' : ' apagado'}`} onClick={() => { cambiarSonido({ activo: !sonido.activo }); if (!sonido.activo) setTimeout(() => sonar('alta'), 50); }}
          title={sonido.activo ? 'Sonido activado: clic para silenciar' : 'Sonido silenciado: clic para activar'} aria-label="Sonido de avisos">
          {sonido.activo ? <PiSpeakerHigh size={15} /> : <PiSpeakerSlash size={15} />}
        </button>
      </div>
      {novedades.map((nv) => {
        const Icono = ICONO_NOVEDAD[nv.tipo];
        return (
          <div key={nv.key} className={`cdp-aviso-item novedad ${nv.tipo}`}>
            <Icono size={15} />
            <button className="cdp-aviso-cuerpo" onClick={() => onDespacho(nv)}>
              {nv.texto}
              <small>{nv.sub} Hace {fmtCrono(segDesde(nv.at, ahora))}.</small>
            </button>
            {(nv.tipo === 'rechazo' || nv.tipo === 'sinrespuesta') && onReasignar && <button className="cdp-btn mini primario" onClick={() => onReasignar(nv)} title="Enviar otra unidad a esta emergencia">Reasignar</button>}
            <button className="cdp-btn mini" onClick={() => onVisto(nv.key)} title="Quitar este aviso">{nv.tipo === 'cierre' || nv.tipo === 'rechazo' ? 'Visto' : 'Ok'}</button>
          </div>
        );
      })}
      {urgentes.slice(0, MAX_AVISOS_URGENTES).map((i) => (
        <button key={`u-${i.id}`} className="cdp-aviso-item alta" onClick={() => onIncidencia(i)}>
          <PiSiren size={15} />
          <span>
            Urgente sin despachar: {i.corto || i.tipo}
            <small>{i.codigo}{i.jurisdiccion ? `, ${i.jurisdiccion}` : ''}, hace {fmtCrono(segDesde(i.registrado, ahora))}. Clic para despachar.</small>
          </span>
        </button>
      ))}
      {atrasados.map((d) => (
        <button key={`a-${d.id}`} className="cdp-aviso-item atraso" onClick={() => onDespacho(d)}>
          <PiWarning size={15} />
          <span>
            {d.unit_code} no ha llegado a {d.incident_code ?? 'punto marcado'}
            <small>Lleva {fmtCrono(segDesde(d.assigned_at, ahora))} en camino{d.ruta ? `, le faltan ${fmtMin(d.ruta.duration_s)}` : ''}. Clic para ver en el mapa.</small>
          </span>
        </button>
      ))}
      {urgentes.length > MAX_AVISOS_URGENTES && <div className="cdp-avisos-vacio">Y {urgentes.length - MAX_AVISOS_URGENTES} urgentes más en la lista de incidencias.</div>}
      {!n && <div className="cdp-avisos-vacio">Sin avisos: no hay urgentes de los últimos {URGENTE_MIN} min sin despachar, unidades atrasadas ni novedades de las unidades.</div>}
    </div>
  );
};

const Vacio = ({ texto }) => <p className="cdp-empty">{texto}</p>;

// Bitácora: filas de la auditoría ya traducidas por el backend (descripcion, unidad, incidencia, detalle)
const BitacoraLista = ({ rows, cargando }) => {
  if (cargando) return <p className="cdp-empty">Cargando bitácora…</p>;
  if (!rows.length) return <p className="cdp-empty">Sin registros.</p>;
  return (
    <div className="cdp-bitacora">
      {rows.map((r) => (
        <div key={r.id} className="cdp-bit">
          <small>{fmtHora(r.fecha)}</small>
          <span>
            <b>{r.usuario}</b> {r.descripcion.toLowerCase()}{r.unidad ? ` ${r.unidad}` : ''}{r.incidencia ? ` (${r.incidencia})` : ''}
            {r.detalle?.resultado ? `: ${textoResultado(r.detalle.resultado)}` : ''}{r.detalle?.notas ? `. ${r.detalle.notas}` : ''}{r.detalle?.motivo ? `: ${r.detalle.motivo}` : ''}
            {r.detalle?.prioridad && r.accion === 'CONFIGURAR_TIPO_INCIDENCIA' ? ` a ${String(r.detalle.prioridad).toLowerCase()} (${r.entidad === 'IncidentTypeConfig' ? r.detalle.corto ?? '' : ''})` : ''}
          </span>
        </div>
      ))}
    </div>
  );
};

const Cargando = () => (
  <div className="cdp-cargando" aria-label="Calculando">
    {[0, 1, 2].map((i) => <div key={i} className="cdp-skel" />)}
  </div>
);

const leerLeyenda = () => { try { return localStorage.getItem('cdp.leyenda') === '1'; } catch { return false; } };

// Leyenda del mapa (se abre con el botón "Leyenda" de la barra de capas). Explica la regla
// forma = qué es, color = estado.
const BarraMapa = () => {
  return (
    <div className="cdp-barra">
      {(
        <div className="cdp-leyenda" role="region" aria-label="Leyenda del mapa">
          <div className="cdp-leyenda-col">
            <b>Qué es</b>
            <div><SimboloMovil subtipo="CAMION" size={20} /> Camioneta</div>
            <div><SimboloMovil subtipo="MOTO" size={20} /> Moto</div>
            <div><SimboloAPie tipo="RADIO" size={20} /> Sereno a pie con radio</div>
            <div><SimboloAPie tipo="BODYCAM" size={20} /> Bodycam</div>
            <div><SimboloCamara size={20} /> Cámara fija</div>
            <div><span className="lg-inc" /> Incidencia reciente</div>
            <div><SimboloZona nivel="alto" /> Zona de riesgo (más rojo, más riesgo)</div>
          </div>
          <div className="cdp-leyenda-col">
            <b>Estado (color)</b>
            {ESTADOS.map((e) => (
              <div key={e.key}><span className="lg-estado" style={{ background: COLOR[e.key] }} /> {e.label}<small>{e.desc}</small></div>
            ))}
            <div><span className="lg-estado" style={{ background: COLOR.bodycam }} /> Bodycam disponible<small>Verde para no confundirla con el sereno con radio</small></div>
            <div><span className="lg-estado" style={{ background: COLOR.emergencia }} /> Emergencia</div>
            <div><span className="lg-linea" /> Ruta de patrullaje<small>Punteada: ruta manual</small></div>
          </div>
        </div>
      )}
    </div>
  );
};

const Kpi = ({ valor, label, sub, tono }) => (
  <div className={`cdp-kpi ${tono ?? ''}`}>
    <div className="cdp-kpi-num">{valor}</div>
    <div className="cdp-kpi-label">{label}</div>
    {sub && <div className="cdp-kpi-sub">{sub}</div>}
  </div>
);

const Resumen = ({ estado, enLinea, metricas, planes, zonas, cobertura, turno, ocupado, onVerificar, sinMovil, calor, verCalor, onCalor, onRecargarCalor, onInforme, bitacora, bitacoraFiltro, setBitacoraFiltro, onBitacora }) => {
  const m = estado?.moviles;
  const motor = estado?.motor_predictivo;
  const inicio = TURNOS.find((t) => t.value === turno)?.horas.split('-')[0];
  return (
    <section>
      <div className="cdp-kpis">
        <Kpi valor={m ? `${enLinea} de ${m.total}` : '-'} label="Móviles con GPS" sub={m ? `${m.sin_reporte_mas_de_un_dia} radios sin reportar hace más de 1 día` : null} tono={m && enLinea / m.total < 0.5 ? 'alerta' : ''} />
        <Kpi valor={m ? m.a_pie.radios.en_linea : '-'} label="Serenos a pie con radio" sub={m ? `de ${m.a_pie.radios.total} radios portátiles` : null} />
        <Kpi valor={m ? m.a_pie.bodycams.en_linea : '-'} label="Bodycams en línea" sub={m ? `de ${m.a_pie.bodycams.total} activas` : null} />
        <Kpi valor={zonas.length} label="Zonas de riesgo delictivo" sub={motor ? `Modelo con datos al ${motor.ultima_fecha}` : 'Motor predictivo sin conexión'} tono={motor ? '' : 'alerta'} />
      </div>

      {sinMovil.length > 0 && (
        <div className="cdp-alerta">
          <PiWarning size={16} />
          <div><b>Jurisdicciones sin móvil con GPS:</b> {sinMovil.join(', ')}.</div>
        </div>
      )}

      {m && (
        <div className="cdp-card">
          <h3>Radios de vehículo</h3>
          <table className="cdp-tabla">
            <thead><tr><th>Tipo</th><th>Con GPS</th><th>Total</th></tr></thead>
            <tbody>
              {Object.entries(m.por_tipo).map(([t, v]) => (
                <tr key={t}>
                  <td><span className="cdp-tipo"><IconoVehiculo subtipo={t} size={14} /> {{ MOTO: 'Motos', CAMION: 'Camionetas', AUTOMOVIL: 'Autos' }[t] ?? t}</span></td>
                  <td><b>{v.en_linea}</b></td><td>{v.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cdp-muted">Con GPS significa que reportó en los últimos {m.minutos_en_linea} min.</p>
        </div>
      )}

      <div className="cdp-card">
        <h3>Cobertura de zonas de riesgo</h3>
        <p className="cdp-muted">Cuántas paradas visitaron las móviles, según su recorrido GPS real.</p>
        <div className="cdp-row">
          <button className="cdp-btn" disabled={!!ocupado || !planes.length} onClick={() => onVerificar(true)}>
            {ocupado === 'verificar' ? 'Verificando' : `Desde las ${inicio}`}
          </button>
          <button className="cdp-btn" disabled={!!ocupado || !planes.length} onClick={() => onVerificar(false)}>
            Desde que se crearon las rutas
          </button>
        </div>
        {cobertura && (
          <>
            <div className="cdp-cobertura">
              <div className="cdp-kpi-num">{cobertura.pct ?? 0}%</div>
              <div>{cobertura.visitadas} de {cobertura.paradas} paradas visitadas</div>
            </div>
            {cobertura.por_jurisdiccion?.length > 0 && (
              <table className="cdp-tabla">
                <thead><tr><th>Jurisdicción</th><th>Móviles</th><th>Paradas</th><th>Cumplido</th></tr></thead>
                <tbody>
                  {cobertura.por_jurisdiccion.map((j) => (
                    <tr key={j.jurisdiccion}><td>{j.jurisdiccion}</td><td>{j.moviles}</td><td>{j.visitadas}/{j.paradas}</td><td><b className={j.pct >= 70 ? 'ok-txt' : ''}>{j.pct ?? '-'}%</b></td></tr>
                  ))}
                </tbody>
              </table>
            )}
            {cobertura.por_movil?.length > 0 && (
              <details className="cdp-detalle">
                <summary>Por móvil ({cobertura.por_movil.length})</summary>
                <table className="cdp-tabla">
                  <tbody>
                    {cobertura.por_movil.map((m) => (
                      <tr key={m.unidad}><td>{m.unidad}</td><td className="cdp-muted">{m.jurisdiccion}</td><td>{m.error ? <span className="cdp-muted">{m.error}</span> : `${m.visitadas}/${m.paradas}`}</td><td><b>{m.pct ?? '-'}%</b></td></tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
          </>
        )}
      </div>

      <div className="cdp-card">
        <h3>Mapa de calor de cobertura</h3>
        <p className="cdp-muted">Por dónde patrullaron de verdad las móviles con ruta en el turno, sobre las zonas de riesgo. Las zonas sin pasar quedan punteadas.</p>
        <div className="cdp-row">
          <button className={`cdp-btn${verCalor ? ' primario' : ''}`} disabled={ocupado === 'calor'} onClick={onCalor}>
            <PiFire size={15} /> {ocupado === 'calor' ? 'Calculando' : verCalor ? 'Ocultar calor' : 'Ver en el mapa'}
          </button>
          {calor && <button className="cdp-btn" disabled={ocupado === 'calor'} onClick={onRecargarCalor}><PiArrowClockwise size={15} /> Actualizar</button>}
        </div>
        {calor && (
          <>
            <div className="cdp-cobertura">
              <div className="cdp-kpi-num">{calor.pct ?? 0}%</div>
              <div>{calor.zonas_cubiertas} de {calor.zonas_total} zonas de riesgo con alguna móvil a menos de {calor.radio_m} m{calor.en_curso ? ' (turno en curso)' : ''}</div>
            </div>
            {calor.por_jurisdiccion?.length > 0 && (
              <table className="cdp-tabla">
                <thead><tr><th>Jurisdicción</th><th>Móviles con ruta</th><th>Zonas cubiertas</th></tr></thead>
                <tbody>
                  {calor.por_jurisdiccion.map((j) => (
                    <tr key={j.jurisdiccion}><td>{j.jurisdiccion}</td><td>{j.moviles}</td><td><b className={j.pct >= 70 ? 'ok-txt' : ''}>{j.cubiertas}/{j.zonas}</b></td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      <div className="cdp-card">
        <h3>Informe del turno</h3>
        <p className="cdp-muted">Tiempos de despacho y llegada, despachos por jurisdicción y tipo, rutas, alertas y unidades sin reporte. Se descarga en Excel o se imprime a PDF.</p>
        <div className="cdp-row">
          <button className="cdp-btn primario" onClick={onInforme}><PiFileText size={15} /> Ver informe</button>
        </div>
      </div>

      <div className="cdp-card">
        <h3>Bitácora</h3>
        <p className="cdp-muted">Quién despachó, canceló, cerró o cambió una ruta, con hora. Últimas 24 h.</p>
        <div className="cdp-row">
          <input className="cdp-filtro" placeholder="Filtrar por incidencia o unidad" aria-label="Filtrar bitácora" value={bitacoraFiltro} onChange={(e) => setBitacoraFiltro(e.target.value)} />
          <button className="cdp-btn" onClick={onBitacora}><PiNotebook size={15} /> {bitacora ? 'Actualizar' : 'Ver bitácora'}</button>
        </div>
        {bitacora && (
          <BitacoraLista rows={(bitacora.rows ?? []).filter((r) => {
            const q = bitacoraFiltro.trim().toUpperCase();
            return !q || String(r.incidencia ?? '').toUpperCase().includes(q) || String(r.unidad ?? '').toUpperCase().includes(q) || String(r.usuario ?? '').toUpperCase().includes(q);
          }).slice(0, 150)} />
        )}
      </div>

      {metricas && (
        <div className="cdp-card">
          <h3>Despacho en los últimos 7 días</h3>
          <table className="cdp-tabla">
            <tbody>
              <tr><td>Emergencias atendidas</td><td><b>{metricas.emergencias ?? metricas.despachos}</b></td></tr>
              <tr><td>Unidades despachadas</td><td><b>{metricas.despachos}</b></td></tr>
              <tr><td>Con llegada detectada</td><td><b>{metricas.con_llegada}</b></td></tr>
              {(metricas.recepcion_a_despacho_mediana_s ?? null) !== null && <tr><td>De recibida a despachada (mediana)</td><td><b>{fmtMin(metricas.recepcion_a_despacho_mediana_s)}</b></td></tr>}
              <tr><td>Tiempo de respuesta mediano</td><td><b>{fmtMin(metricas.respuesta_mediana_s)}</b></td></tr>
              <tr><td>Tiempo de respuesta p90</td><td><b>{fmtMin(metricas.respuesta_p90_s)}</b></td></tr>
              <tr><td>Se eligió la primera sugerencia</td><td><b>{metricas.eligieron_primera_sugerencia}</b></td></tr>
              {metricas.por_prioridad?.ALTA > 0 && <tr><td>De prioridad alta</td><td><b>{metricas.por_prioridad.ALTA}</b></td></tr>}
              {metricas.por_resultado?.FALSA_ALARMA > 0 && <tr><td>Falsas alarmas</td><td><b>{metricas.por_resultado.FALSA_ALARMA}</b></td></tr>}
              {metricas.por_resultado?.DERIVADO_PNP > 0 && <tr><td>Derivados a PNP</td><td><b>{metricas.por_resultado.DERIVADO_PNP}</b></td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default CentroDespacho;
