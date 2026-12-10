// Control de rutas inteligentes: motor (pesos por tipo, recálculo, reglas), rutas activas por conductor y
// la ruta tal como la ve el conductor en su tablet, con agregar/quitar punto, bloquear calle y mensaje.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Circle, Tooltip, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  PiArrowClockwise, PiPushPin, PiPushPinSlash, PiPlus, PiTrash, PiProhibit, PiChatText, PiPaperPlaneRight,
  PiPencilSimpleLine, PiWarning, PiSecurityCamera, PiWifiSlash, PiPath, PiCrosshair, PiX,
} from 'react-icons/pi';
import { CENTRO_SJL, fmtHora, fmtKm, segDesde } from './util';
import { estadoParada } from './unidades';
import * as api from '../../services/patrullajeService';

const HORAS_CALOR = [[6, '6 h'], [24, '24 h'], [72, '72 h'], [168, '7 d'], [360, '15 d'], [720, '30 d']];
const RECALCULO = [[null, 'No'], [5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min']];

/** Estado de la ruta de una móvil para la central. */
export const estadoRutaMovil = (p, movil, alertas) => {
  const desviada = alertas.some((a) => a.type === 'DESVIADO' && a.unit_issi === p.unit_issi);
  if (movil && !movil.en_linea) return { key: 'sin_senal', label: 'Sin señal · congelada', tono: 'rojo' };
  if (movil?.despacho_abierto) return { key: 'pausa', label: 'Pausada · en incidencia', tono: 'naranja' };
  if (desviada) return { key: 'desviado', label: 'Desviado', tono: 'rojo' };
  if (p.locked) return { key: 'fijada', label: 'Fijada por operador', tono: 'violeta' };
  return { key: 'siguiendo', label: 'Siguiendo ruta', tono: 'azul' };
};

const pctHechas = (p) => (p.stops.length ? Math.round((100 * p.stops.filter((s) => s.completed_at || s.visited_at).length) / p.stops.length) : 0);
const numIcono = (n, color) => L.divIcon({ className: 'ria-num', html: `<span style="background:${color}">${n}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] });

const Encuadre = ({ puntos, clave }) => {
  const map = useMap();
  useEffect(() => {
    if (puntos.length > 1) map.fitBounds(puntos, { padding: [20, 20], maxZoom: 16 });
    else if (puntos.length === 1) map.setView(puntos[0], 15);
    // Solo al cambiar de ruta (clave), no en cada actualización
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, clave]);
  return null;
};
const Clic = ({ onClick }) => { useMapEvents({ click: (e) => onClick?.(e.latlng) }); return null; };

const RutasIA = ({ planes, moviles, alertas, zonas, puede, avisar, onCambio, generador, onRutaManual, oscuro, ahora }) => {
  const [cfg, setCfg] = useState(null);
  const [pesos, setPesos] = useState({});
  const [jur, setJur] = useState('Todas');
  const [sel, setSel] = useState(null);
  const [modo, setModo] = useState(null); // null | 'agregar' | 'bloquear'
  const [bloqueos, setBloqueos] = useState([]);
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [verGenerar, setVerGenerar] = useState(false);

  const cargarCfg = useCallback(async () => {
    try {
      const c = await api.obtenerConfigRutas();
      setCfg(c);
      setPesos(Object.fromEntries(c.pesos.map((p) => [p.grupo, p.peso])));
    } catch (e) { avisar(e.message, 'error'); }
  }, [avisar]);
  const cargarBloqueos = useCallback(() => api.obtenerBloqueos().then(setBloqueos).catch(() => {}), []);
  useEffect(() => { cargarCfg(); cargarBloqueos(); }, [cargarCfg, cargarBloqueos]);

  const porIssi = useMemo(() => new Map(moviles.map((m) => [m.issi, m])), [moviles]);
  const jurs = useMemo(() => ['Todas', ...[...new Set(planes.map((p) => p.jurisdiction ?? 'Sin jurisdicción'))].sort()], [planes]);
  const visibles = planes.filter((p) => jur === 'Todas' || (p.jurisdiction ?? 'Sin jurisdicción') === jur);
  const plan = planes.find((p) => p.id === sel) ?? visibles[0] ?? null;
  const movilPlan = plan ? porIssi.get(plan.unit_issi) : null;

  const guardarCfg = async (cambios, aplicar = false) => {
    setOcupado('cfg');
    try {
      const c = await api.guardarConfigRutas(cambios);
      setCfg(c);
      setPesos(Object.fromEntries(c.pesos.map((p) => [p.grupo, p.peso])));
      if (aplicar) {
        const auto = planes.filter((p) => p.source === 'AUTO' && !p.locked);
        let ok = 0;
        for (const p of auto) { try { await api.recalcularRuta(p.id); ok++; } catch { /* sin zonas nuevas */ } }
        avisar(`Motor guardado. ${ok} de ${auto.length} rutas inteligentes recalculadas con los nuevos pesos (las fijadas no se tocan).`);
        onCambio();
      }
    } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  };

  const accion = async (key, fn, ok) => {
    setOcupado(key);
    try { const r = await fn(); if (ok) avisar(typeof ok === 'function' ? ok(r) : ok); onCambio(); return r; } catch (e) { avisar(e.message, 'error'); return null; } finally { setOcupado(''); }
  };

  const clicMapa = async (ll) => {
    if (!plan || !modo) return;
    if (modo === 'agregar') {
      const motivo = window.prompt('Motivo del punto (lo verá el conductor):', 'Punto agregado por la central');
      if (motivo === null) return;
      setModo(null);
      await accion('agregar', () => api.agregarParadaRuta(plan.id, { lat: ll.lat, lng: ll.lng, motivo }), 'Punto agregado. La ruta quedó fijada para que el recálculo no lo quite.');
    } else {
      const motivo = window.prompt('¿Por qué se bloquea esta calle? (obra, evento, peligro…)');
      if (!motivo?.trim()) return;
      const horas = Number(window.prompt('¿Por cuántas horas? (vacío = hasta quitarlo)', '4')) || undefined;
      setModo(null);
      const r = await accion('bloquear', () => api.bloquearCalle({ lat: ll.lat, lng: ll.lng, radio_m: 150, motivo: motivo.trim(), horas }),
        (x) => (x.rutas_afectadas.length ? `Calle bloqueada. Se quitaron sus paradas de: ${x.rutas_afectadas.join(', ')}.` : 'Calle bloqueada: ninguna ruta tenía paradas ahí. Las nuevas rutas la evitan.'));
      if (r) cargarBloqueos();
    }
  };

  const enviarMensaje = async () => {
    if (!plan || !mensaje.trim()) return;
    const r = await accion('msg', () => api.enviarMensajeMovil(plan.unit_issi, mensaje.trim()),
      (x) => (x.celulares ? `Mensaje enviado a ${plan.unit_code}.` : `Mensaje guardado: ${plan.unit_code} lo verá al abrir la app.`));
    if (r) setMensaje('');
  };

  // Avisos de rutas: desvíos, móviles sin señal con ruta y alertas de cámaras (nuevas zonas calientes)
  const avisos = alertas.filter((a) => ['DESVIADO', 'ALERTA_CAMARA'].includes(a.type) || (a.type === 'SIN_REPORTE' && planes.some((p) => p.unit_issi === a.unit_issi)));

  const est = plan ? estadoRutaMovil(plan, movilPlan, alertas) : null;
  const siguiente = plan?.stops.find((s) => s.arrived_at && !(s.completed_at || s.visited_at)) ?? plan?.stops.find((s) => !(s.completed_at || s.visited_at));
  const puntosMapa = plan ? [...(Array.isArray(plan.route) ? plan.route : []), ...plan.stops.map((s) => [s.lat, s.lng])] : [];

  return (
    <div className="ria">
      {avisos.length > 0 && (
        <div className="ria-avisos">
          {avisos.slice(0, 4).map((a) => (
            <span key={a.id} className={`ria-aviso ${a.type === 'DESVIADO' ? 'rojo' : a.type === 'ALERTA_CAMARA' ? 'naranja' : 'gris'}`}>
              {a.type === 'DESVIADO' ? <PiPath size={13} /> : a.type === 'ALERTA_CAMARA' ? <PiSecurityCamera size={13} /> : <PiWifiSlash size={13} />}
              {a.message}
            </span>
          ))}
        </div>
      )}
      <div className="ria-grid">
        {/* ── Motor ── */}
        <section className="ria-col">
          <div className="fm-card">
            <h3>Motor de ruta inteligente</h3>
            <p className="cdp-muted">Reglas para todas las móviles en patrullaje.</p>
            {!cfg && <p className="cdp-muted">Cargando…</p>}
            {cfg && (
              <>
                <div className="ria-sub">Datos del mapa de calor</div>
                <div className="ria-chips">
                  {HORAS_CALOR.map(([h, l]) => (
                    <button key={h} className={cfg.heat_hours === h ? 'on' : ''} disabled={!puede.anular || ocupado === 'cfg'} onClick={() => guardarCfg({ horas_calor: h })}>{l}</button>
                  ))}
                </div>
                <div className="ria-sub">Recalcular rutas cada</div>
                <div className="ria-chips">
                  {RECALCULO.map(([m, l]) => (
                    <button key={l} className={(cfg.recalc_min ?? null) === m ? 'on' : ''} disabled={!puede.anular || ocupado === 'cfg'} onClick={() => guardarCfg({ recalcular_min: m })}>{l}</button>
                  ))}
                </div>
                <small className="cdp-muted">Al recalcular conserva los puntos hechos y el punto donde está; no toca las rutas fijadas ni las que están en un despacho.</small>

                <div className="ria-sub">Peso por tipo de delito</div>
                <small className="cdp-muted">Solo cuentan incidencias delictivas (igual que las zonas de riesgo). Los delitos recientes de cada tipo cerca de una zona la suben de prioridad.</small>
                {cfg.pesos.map((p) => (
                  <div key={p.grupo} className="ria-peso">
                    <div><span>{p.etiqueta}</span><b>{pesos[p.grupo]}/10</b></div>
                    <input type="range" min={0} max={10} value={pesos[p.grupo] ?? p.peso} disabled={!puede.anular}
                      onChange={(e) => setPesos((x) => ({ ...x, [p.grupo]: Number(e.target.value) }))} aria-label={`Peso de ${p.etiqueta}`} />
                  </div>
                ))}

                <div className="ria-sub">Reglas</div>
                <label className="cdp-check"><input type="checkbox" checked disabled /> Ruta solo dentro de su jurisdicción (obligatorio)</label>
                <label className="cdp-check"><input type="checkbox" checked={cfg.no_repeat_min > 0} disabled={!puede.anular} onChange={(e) => guardarCfg({ no_repetir_min: e.target.checked ? 30 : 0 })} /> No repetir el mismo punto en 30 minutos</label>
                <label className="cdp-check"><input type="checkbox" checked={cfg.use_camera_alerts} disabled={!puede.anular} onChange={(e) => guardarCfg({ alertas_camaras: e.target.checked })} /> Sumar alertas de cámaras (MIT) como punto caliente</label>
                <label className="cdp-check"><input type="checkbox" checked={cfg.allow_shared} disabled={!puede.anular} onChange={(e) => guardarCfg({ repetir_zonas: e.target.checked })} /> Repetir zonas entre móviles de la misma jurisdicción</label>
                {puede.anular && (
                  <button className="cdp-btn primario ancho ria-aplicar" disabled={ocupado === 'cfg'} onClick={() => guardarCfg({ pesos }, true)}>
                    {ocupado === 'cfg' ? 'Aplicando…' : 'Aplicar a todas las móviles'}
                  </button>
                )}
              </>
            )}
          </div>

          {puede.generar && (
            <div className="fm-card">
              <button className="cdp-toggle" onClick={() => setVerGenerar((v) => !v)} aria-expanded={verGenerar}>
                <h3>Asignar ruta inteligente</h3><small>{verGenerar ? 'Ocultar' : 'Elegir móviles'}</small>
              </button>
              {verGenerar && generador}
            </div>
          )}
          {puede.crearManual && (
            <button className="cdp-btn ancho" onClick={onRutaManual}><PiPencilSimpleLine size={15} /> Ruta manual (orden de autoridad)</button>
          )}
        </section>

        {/* ── Rutas activas por conductor ── */}
        <section className="ria-col ria-centro">
          <div className="fm-card">
            <div className="fm-card-head"><h3>Rutas activas por conductor</h3><small>{planes.length} rutas</small></div>
            <div className="ria-chips filtros">
              {jurs.map((j) => <button key={j} className={jur === j ? 'on' : ''} onClick={() => setJur(j)}>{j}</button>)}
            </div>
            {!visibles.length && <p className="cdp-empty">No hay rutas activas en este turno. Asigna rutas inteligentes desde la izquierda.</p>}
            <div className="ria-lista">
              {visibles.map((p) => {
                const m = porIssi.get(p.unit_issi);
                const e = estadoRutaMovil(p, m, alertas);
                const pct = pctHechas(p);
                const desde = p.recalculated_at ?? p.created_at;
                return (
                  <div key={p.id} className={`ria-ruta ${e.tono}${plan?.id === p.id ? ' sel' : ''}`} onClick={() => setSel(p.id)} role="button" tabIndex={0}
                    onKeyDown={(ev) => { if (ev.key === 'Enter') setSel(p.id); }}>
                    <div className="ria-ruta-head">
                      <div>
                        <b className="ria-codigo">{p.unit_code}</b> <small className="cdp-muted">{p.jurisdiction ?? ''}</small>
                        <div className="cdp-muted ria-cond">{m?.app?.usuario ?? 'Sin app'}{p.source === 'MANUAL' ? ` · manual: ${p.ordered_by}` : ''}</div>
                      </div>
                      <span className={`ria-estado ${e.tono}`}>{e.label}</span>
                      <div className="ria-cob">
                        <small>Zonas calientes cubiertas</small>
                        <div className="ria-barra"><i style={{ width: `${pct}%` }} /></div>
                        <b>{pct}%</b>
                      </div>
                    </div>
                    <div className="ria-ruta-pie">
                      <small className="cdp-muted">v{p.revision ?? 1} · {Math.round(segDesde(desde, ahora) / 60)} min</small>
                      {p.source === 'AUTO' && puede.anular && (
                        <>
                          <button className="cdp-btn mini" disabled={!!ocupado} onClick={(ev) => { ev.stopPropagation(); accion(`r-${p.id}`, () => api.recalcularRuta(p.id), `${p.unit_code}: ruta recalculada.`); }}>
                            <PiArrowClockwise size={12} /> {ocupado === `r-${p.id}` ? 'Recalculando' : 'Recalcular'}
                          </button>
                          <button className="cdp-btn mini" disabled={!!ocupado} onClick={(ev) => { ev.stopPropagation(); accion(`f-${p.id}`, () => api.fijarRuta(p.id, !p.locked), p.locked ? `${p.unit_code}: ruta liberada (el recálculo vuelve a actualizarla).` : `${p.unit_code}: ruta fijada.`); }}>
                            {p.locked ? <PiPushPinSlash size={12} /> : <PiPushPin size={12} />} {p.locked ? 'Liberar' : 'Fijar'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── Lo que ve el conductor ── */}
        <section className="ria-col">
          <div className="fm-card ria-tablet">
            <div className="fm-card-head">
              <div><small className="cdp-muted">Ruta que ve el conductor en su tablet</small>{plan && <h3>{plan.unit_code}{plan.jurisdiction ? ` · ${plan.jurisdiction}` : ''}</h3>}</div>
              {est && <span className={`ria-estado ${est.tono}`}>{est.label}</span>}
            </div>
            {!plan && <p className="cdp-empty">Elige una ruta de la lista.</p>}
            {plan && (
              <>
                <div className={`ria-mapa${modo ? ' cruz' : ''}`}>
                  <MapContainer center={CENTRO_SJL} zoom={14} className={`fm-mapa-in${oscuro ? ' oscuro' : ''}`} zoomControl={false}>
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} attribution="&copy; OpenStreetMap" />
                    <Encuadre puntos={puntosMapa} clave={`${plan.id}-${plan.revision}`} />
                    <Clic onClick={clicMapa} />
                    {zonas.map((z) => <Circle key={z.id} center={[z.lat, z.lon]} radius={110} pathOptions={{ color: '#ea580c', weight: 0, fillOpacity: 0.12 }} />)}
                    {bloqueos.map((b) => (
                      <Circle key={b.id} center={[b.lat, b.lng]} radius={b.radius_m} pathOptions={{ color: '#dc2626', weight: 2, dashArray: '4 4', fillOpacity: 0.12 }}>
                        <Tooltip>{`Bloqueado: ${b.reason}`}</Tooltip>
                      </Circle>
                    ))}
                    {Array.isArray(plan.route) && <Polyline positions={plan.route} pathOptions={{ color: '#3346c8', weight: 4, opacity: 0.85, dashArray: plan.source === 'MANUAL' ? '8 6' : null }} />}
                    {plan.stops.map((s) => {
                      const hecha = s.completed_at || s.visited_at;
                      return (
                        <Marker key={s.id} position={[s.lat, s.lng]} icon={numIcono(s.order, hecha ? '#15803d' : s.arrived_at ? '#7c3aed' : '#3346c8')}>
                          <Tooltip>{`${s.order}. ${s.reason ?? ''}`}</Tooltip>
                        </Marker>
                      );
                    })}
                    {(movilPlan?.lat ?? null) !== null && (
                      <CircleMarker center={[movilPlan.lat, movilPlan.lng]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#111827', fillOpacity: 1 }}>
                        <Tooltip>{`${movilPlan.codigo} ahora`}</Tooltip>
                      </CircleMarker>
                    )}
                  </MapContainer>
                  {modo && (
                    <div className="ria-modo"><PiCrosshair size={14} /> {modo === 'agregar' ? 'Clic donde va el nuevo punto' : 'Clic en la calle a bloquear'}
                      <button onClick={() => setModo(null)}><PiX size={12} /></button></div>
                  )}
                </div>
                <div className="ria-sub">Puntos de patrullaje {siguiente ? `· siguiente: ${siguiente.order}` : '· completa'}</div>
                <ol className="ria-puntos">
                  {plan.stops.map((s) => {
                    const ep = estadoParada(s);
                    const hecha = s.completed_at || s.visited_at;
                    const nivel = String(s.level ?? '').toLowerCase();
                    return (
                      <li key={s.id} className={`${hecha ? 'hecha' : ''}${siguiente?.id === s.id ? ' siguiente' : ''}`}>
                        <span className="ria-n">{s.order}</span>
                        <div>
                          <b>{(s.reason ?? 'Parada').split('(')[0].trim()}</b>
                          <small className="cdp-muted">{ep ? ep.texto : `${s.dwell_min} min de permanencia`}{s.completed_at ? ` · ${fmtHora(s.completed_at)}` : ''}</small>
                        </div>
                        {nivel && <span className={`ria-nivel ${nivel.startsWith('alt') ? 'alta' : nivel.startsWith('med') ? 'media' : 'baja'}`}>{nivel.startsWith('alt') ? 'Alta' : nivel.startsWith('med') ? 'Media' : 'Baja'}</span>}
                        {puede.anular && !hecha && !s.arrived_at && (
                          <button className="cdp-icon-btn" title="Quitar este punto" aria-label={`Quitar punto ${s.order}`} disabled={!!ocupado}
                            onClick={() => { if (window.confirm(`¿Quitar el punto ${s.order} de la ruta de ${plan.unit_code}?`)) accion(`q-${s.id}`, () => api.quitarParadaRuta(s.id), 'Punto quitado.'); }}>
                            <PiTrash size={13} />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ol>
                {puede.anular && (
                  <>
                    <div className="ria-botones">
                      <button className={`cdp-btn${modo === 'agregar' ? ' primario' : ''}`} onClick={() => setModo(modo === 'agregar' ? null : 'agregar')}><PiPlus size={14} /> Agregar punto</button>
                      <button className={`cdp-btn${modo === 'bloquear' ? ' primario' : ''}`} onClick={() => setModo(modo === 'bloquear' ? null : 'bloquear')}><PiProhibit size={14} /> Bloquear calle</button>
                    </div>
                    <div className="fm-mensaje">
                      <PiChatText size={15} />
                      <input placeholder={`Mensaje a ${plan.unit_code}`} maxLength={300} value={mensaje} onChange={(e) => setMensaje(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') enviarMensaje(); }} />
                      <button className="cdp-icon-btn" aria-label="Enviar mensaje" disabled={!mensaje.trim() || !!ocupado} onClick={enviarMensaje}><PiPaperPlaneRight size={15} /></button>
                    </div>
                    <button className="cdp-btn primario ancho" disabled={!!ocupado} onClick={() => accion('enviar', () => api.enviarRutaApp(plan.id),
                      (r) => (r.enviada ? `Ruta enviada a la tablet de ${plan.unit_code}.` : `${plan.unit_code} no tiene la app conectada: la verá al abrirla.`))}>
                      <PiPaperPlaneRight size={15} /> Enviar ruta a la tablet del conductor
                    </button>
                  </>
                )}
                <small className="cdp-muted">{fmtKm(plan.distance_m)} por calles{plan.model_version ? ` · ${plan.model_version}` : ''}</small>
                {bloqueos.length > 0 && (
                  <div className="ria-bloqueos">
                    <div className="ria-sub"><PiWarning size={13} /> Calles bloqueadas ({bloqueos.length})</div>
                    {bloqueos.map((b) => (
                      <div key={b.id} className="ria-bloqueo">
                        <span>{b.reason}<small className="cdp-muted">{b.until ? ` · hasta ${fmtHora(b.until)}` : ' · hasta quitarlo'}</small></span>
                        {puede.anular && <button className="cdp-link" onClick={async () => { await accion(`b-${b.id}`, () => api.quitarBloqueo(b.id), 'Bloqueo quitado.'); cargarBloqueos(); }}>Quitar</button>}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default RutasIA;
