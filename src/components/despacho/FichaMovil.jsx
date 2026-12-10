// Ficha del móvil: cómo rindió la móvil en un día (km, incidencias, llegada, cumplimiento de su ruta),
// incidencias atendidas, recorrido con línea de tiempo, últimos 14 días, tripulación y vehículo.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import ExcelJS from 'exceljs';
import {
  PiArrowLeft, PiDownloadSimple, PiMapTrifold, PiPlay, PiPause, PiPencilSimple, PiFloppyDisk, PiX, PiWrench,
  PiVideoCamera, PiCellSignalFull, PiCellSignalSlash, PiChatText, PiPaperPlaneRight,
} from 'react-icons/pi';
import { CENTRO_SJL, fmtHora, fmtMin, hoyLima, textoResultado } from './util';
import * as api from '../../services/patrullajeService';

const ESTADO_MOVIL = {
  PATRULLANDO: { label: 'Patrullando', color: '#3346c8' },
  EN_INCIDENCIA: { label: 'En incidencia', color: '#ea580c' },
  FUERA_SERVICIO: { label: 'En base', color: '#64748b' },
  SIN_SENAL: { label: 'Sin señal', color: '#dc2626' },
};
const ESTADO_INC = {
  ASIGNADO: ['En camino', 'naranja'], EN_LUGAR: ['En atención', 'naranja'], CERRADO: ['Cerrada', 'verde'],
  CANCELADO: ['Cancelada', 'gris'], REPORTADA: ['Reportada', 'azul'], ATENDIDA: ['Atendida', 'verde'],
};
const estadoInc = (i) => {
  if (String(i.resultado ?? '').startsWith('DERIVADO')) return ['Derivada a ' + textoResultado(i.resultado).replace('Derivado a ', ''), 'azul'];
  if (i.resultado === 'RECHAZADO') return ['No pudo atender', 'rojo'];
  return ESTADO_INC[i.estado] ?? [i.estado, 'gris'];
};
const iniciales = (n) => String(n ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const fmtDia = (f) => { const [, m, d] = f.split('-'); return `${d}/${m}`; };

const Encuadre = ({ puntos }) => {
  const map = useMap();
  useEffect(() => {
    if (puntos.length > 1) map.fitBounds(puntos, { padding: [24, 24], maxZoom: 16 });
    else if (puntos.length === 1) map.setView(puntos[0], 16);
  }, [map, puntos]);
  return null;
};

const FichaMovil = ({ moviles, issi, setIssi, onVerEnMapa, avisar, puedeEditar, oscuro }) => {
  const [fecha, setFecha] = useState(hoyLima());
  const [f, setF] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [editar, setEditar] = useState(null);
  const [t, setT] = useState(1); // posición en la línea de tiempo (0-1)
  const [play, setPlay] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const playRef = useRef(null);

  const cargar = useCallback(async () => {
    if (!issi) return;
    setCargando(true);
    try { setF(await api.obtenerFichaMovil(issi, fecha)); setT(1); } catch (e) { avisar(e.message, 'error'); setF(null); } finally { setCargando(false); }
  }, [issi, fecha, avisar]);
  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    if (!play) return undefined;
    playRef.current = setInterval(() => setT((x) => (x >= 1 ? (setPlay(false), 1) : Math.min(1, x + 0.004))), 60);
    return () => clearInterval(playRef.current);
  }, [play]);

  const rec = useMemo(() => f?.recorrido ?? [], [f]);
  const idx = rec.length ? Math.round(t * (rec.length - 1)) : 0;
  const recorridoHasta = useMemo(() => rec.slice(0, idx + 1).map((p) => [p.lat, p.lng]), [rec, idx]);
  const encuadre = useMemo(() => {
    const pts = rec.map((p) => [p.lat, p.lng]);
    (f?.incidencias ?? []).forEach((i) => { if ((i.lat ?? null) !== null) pts.push([i.lat, i.lng]); });
    if (!pts.length && (f?.movil?.lat ?? null) !== null) pts.push([f.movil.lat, f.movil.lng]);
    return pts;
  }, [f, rec]);

  const ordenados = useMemo(() => [...moviles].sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true })), [moviles]);

  const guardar = async () => {
    try {
      const n = (v) => (v === '' || v === null || v === undefined ? undefined : Number(v));
      await api.guardarVehiculo(issi, {
        placa: editar.placa ?? '', modelo: editar.modelo ?? '', bodycam: editar.bodycam ?? '',
        odometro_km: editar.odometro_cambiado ? n(editar.odometro_km) : undefined,
        proximo_mantenimiento_km: n(editar.proximo_mantenimiento_km),
      });
      setEditar(null);
      avisar('Datos del vehículo guardados.');
      cargar();
    } catch (e) { avisar(e.message, 'error'); }
  };

  const enviarMensaje = async () => {
    if (!mensaje.trim()) return;
    try {
      const r = await api.enviarMensajeMovil(issi, mensaje.trim());
      avisar(r.celulares ? `Mensaje enviado a ${f.movil.codigo}: le llega al instante.` : `Mensaje guardado: ${f.movil.codigo} lo verá al abrir la app (no está conectada).`, r.celulares ? 'ok' : 'alerta');
      setMensaje('');
    } catch (e) { avisar(e.message, 'error'); }
  };

  const exportar = async () => {
    if (!f) return;
    const wb = new ExcelJS.Workbook();
    wb.creator = 'SIVECAM';
    const r = wb.addWorksheet('Resumen');
    r.columns = [{ header: 'Dato', key: 'k', width: 34 }, { header: 'Valor', key: 'v', width: 36 }];
    const ind = f.indicadores;
    [
      ['Móvil', f.movil.codigo], ['Fecha', f.fecha], ['Placa', f.vehiculo.placa ?? '-'], ['Modelo', f.vehiculo.modelo ?? '-'],
      ['Jurisdicción', f.movil.jurisdiccion ?? '-'], ['Conductor', f.tripulacion?.conductor ?? '-'], ['Sereno acompañante', f.tripulacion?.acompanante ?? '-'],
      ['Recorrido (km)', ind.km], ['Incidencias', ind.incidencias], ['Cerradas', ind.cerradas], ['Derivadas', ind.derivadas], ['En curso', ind.en_curso],
      ['No pudo atender', ind.rechazadas], ['Llegada promedio', ind.llegada_promedio_s === null ? '-' : fmtMin(ind.llegada_promedio_s)],
      ['Cumplimiento de ruta', ind.cumplimiento_ruta_pct === null ? '-' : `${ind.cumplimiento_ruta_pct}% (${ind.paradas_hechas}/${ind.paradas} paradas)`],
      ['Odómetro (km)', f.vehiculo.odometro_km ?? '-'], ['Próximo mantenimiento (km)', f.vehiculo.proximo_mantenimiento_km ?? '-'],
    ].forEach(([k, v]) => r.addRow({ k, v }));
    const h = wb.addWorksheet('Incidencias');
    h.columns = [
      { header: 'Hora', key: 'hora', width: 10 }, { header: 'Código', key: 'codigo', width: 16 }, { header: 'Tipo', key: 'tipo', width: 44 },
      { header: 'Ubicación', key: 'ubicacion', width: 34 }, { header: 'Origen', key: 'origen', width: 28 },
      { header: 'Llegada', key: 'llegada', width: 12 }, { header: 'Estado', key: 'estado', width: 22 },
    ];
    f.incidencias.forEach((i) => h.addRow({ hora: fmtHora(i.hora), codigo: i.codigo ?? '', tipo: i.tipo, ubicacion: i.ubicacion ?? '', origen: i.origen, llegada: i.llegada_s === null ? '-' : fmtMin(i.llegada_s), estado: estadoInc(i)[0] }));
    const d14 = wb.addWorksheet('Últimos 14 días');
    d14.columns = [{ header: 'Fecha', key: 'fecha', width: 14 }, { header: 'Incidencias', key: 'incidencias', width: 12 }, { header: 'Km', key: 'km', width: 10 }];
    f.ultimos_14.forEach((d) => d14.addRow({ ...d, km: d.km ?? '' }));
    const rc = wb.addWorksheet('Recorrido');
    rc.columns = [{ header: 'Hora', key: 't', width: 12 }, { header: 'Latitud', key: 'lat', width: 12 }, { header: 'Longitud', key: 'lng', width: 12 }, { header: 'Velocidad', key: 'v', width: 10 }];
    f.recorrido.forEach((p) => rc.addRow({ t: fmtHora(p.t), lat: p.lat, lng: p.lng, v: p.velocidad ?? '' }));
    [r, h, d14, rc].forEach((ws) => { ws.getRow(1).font = { bold: true }; });
    const blob = new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Ficha ${f.movil.codigo} ${f.fecha}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  if (!issi) {
    return (
      <div className="fm-page">
        <div className="fm-card fm-elegir">
          <h3>Ficha del móvil</h3>
          <p className="cdp-muted">Elige una móvil para ver su historial: recorrido, incidencias atendidas, tiempos de llegada y su ruta.</p>
          <select value="" onChange={(e) => setIssi(e.target.value)}>
            <option value="">Elegir móvil</option>
            {ordenados.map((m) => <option key={m.issi} value={m.issi}>{m.codigo}{m.en_linea ? '' : ' (sin señal)'}</option>)}
          </select>
        </div>
      </div>
    );
  }

  const est = ESTADO_MOVIL[f?.movil?.estado] ?? ESTADO_MOVIL.SIN_SENAL;
  const ind = f?.indicadores;
  const max14 = Math.max(1, ...(f?.ultimos_14 ?? []).map((d) => d.incidencias));
  const maxKm = Math.max(1, ...(f?.ultimos_14 ?? []).map((d) => d.km ?? 0));
  const veh = f?.vehiculo;
  const pctMant = veh?.proximo_mantenimiento_km && veh?.odometro_km ? Math.min(100, Math.round((100 * veh.odometro_km) / veh.proximo_mantenimiento_km)) : null;
  const punto = rec[idx];

  return (
    <div className="fm-page">
      <div className="fm-card fm-cabecera">
        <button className="cdp-link fm-volver" onClick={() => onVerEnMapa(null)}><PiArrowLeft size={13} /> Mapa en vivo</button>
        <div className="fm-cab-fila">
          <div className="fm-ico">🚓</div>
          <div className="fm-placa-bloque">
            <div className="fm-placa-fila">
              <span className="fm-placa">{veh?.placa || f?.movil?.codigo || '…'}</span>
              {f && <span className="fm-chip" style={{ '--c': est.color }}>{est.label}</span>}
            </div>
            <div className="fm-sub">
              <select className="fm-sel-movil" value={issi} onChange={(e) => setIssi(e.target.value)} aria-label="Móvil">
                {ordenados.map((m) => <option key={m.issi} value={m.issi}>Móvil {m.codigo}</option>)}
              </select>
              {veh?.modelo && <span> · {veh.modelo}</span>}
              {f?.movil?.jurisdiccion && <span className="fm-jur"> · {f.movil.jurisdiccion}</span>}
            </div>
          </div>
          <div className="fm-cab-acc">
            <label className="fm-fecha">Fecha del historial
              <input type="date" value={fecha} max={hoyLima()} onChange={(e) => setFecha(e.target.value)} />
            </label>
            <button className="cdp-btn" disabled={!f} onClick={exportar}><PiDownloadSimple size={15} /> Exportar Excel</button>
            <button className="cdp-btn primario" onClick={() => onVerEnMapa(issi)}><PiMapTrifold size={15} /> Ver en mapa</button>
          </div>
        </div>
      </div>

      {cargando && !f && <div className="fm-card"><p className="cdp-muted">Cargando la ficha (recorrido GPS de los últimos 14 días)…</p></div>}

      {f && (
        <>
          <div className="fm-kpis">
            <div className="fm-card fm-kpi"><small>Odómetro</small><b>{veh.odometro_km !== null ? `${veh.odometro_km.toLocaleString('es-PE')} km` : '-'}</b><span>{veh.odometro_km !== null ? 'Lectura + GPS' : 'Sin lectura: edítalo abajo'}</span></div>
            <div className="fm-card fm-kpi"><small>Recorrido {fecha === hoyLima() ? 'hoy' : 'del día'}</small><b>{ind.km} km</b><span>GPS de la radio y la app</span></div>
            <div className="fm-card fm-kpi"><small>Incidencias</small><b>{ind.incidencias}</b><span>{ind.cerradas} cerradas · {ind.derivadas} derivadas · {ind.en_curso} en curso{ind.rechazadas ? ` · ${ind.rechazadas} no pudo` : ''}</span></div>
            <div className="fm-card fm-kpi"><small>Llegada promedio</small><b>{ind.llegada_promedio_s === null ? '-' : fmtMin(ind.llegada_promedio_s)}</b><span>Despachos de la Central</span></div>
            <div className="fm-card fm-kpi"><small>Cumplimiento ruta IA</small><b className={ind.cumplimiento_ruta_pct >= 70 ? 'ok-txt' : ''}>{ind.cumplimiento_ruta_pct === null ? '-' : `${ind.cumplimiento_ruta_pct}%`}</b>
              <span>{ind.paradas ? `${ind.paradas_hechas} de ${ind.paradas} puntos calientes visitados` : 'Sin ruta ese día'}</span></div>
          </div>

          <div className="fm-grid2">
            <div className="fm-card">
              <div className="fm-card-head"><h3>Incidencias atendidas</h3><small>{new Date(`${f.fecha}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}</small></div>
              {!f.incidencias.length && <p className="cdp-empty">Sin incidencias ese día.</p>}
              {f.incidencias.length > 0 && (
                <table className="fm-tabla">
                  <thead><tr><th>#</th><th>Hora</th><th>Tipo</th><th>Ubicación</th><th>Origen</th><th>Llegada</th><th>Estado</th></tr></thead>
                  <tbody>
                    {f.incidencias.map((i, k) => {
                      const [txt, tono] = estadoInc(i);
                      return (
                        <tr key={i.id}>
                          <td><span className="fm-num">{k + 1}</span></td>
                          <td>{fmtHora(i.hora)}</td>
                          <td><b>{i.tipo}</b>{i.codigo && <small className="cdp-muted"> {i.codigo}</small>}</td>
                          <td className="cdp-muted">{i.ubicacion ?? '-'}</td>
                          <td className="cdp-muted">{i.origen}</td>
                          <td>{i.llegada_s === null ? '-' : <b>{fmtMin(i.llegada_s)}</b>}</td>
                          <td><span className={`fm-estado ${tono}`}>{txt}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="fm-card">
              <div className="fm-card-head">
                <h3>Recorrido del turno</h3>
                <button className="cdp-btn mini" disabled={rec.length < 2} onClick={() => { if (t >= 1) setT(0); setPlay((p) => !p); }}>
                  {play ? <PiPause size={13} /> : <PiPlay size={13} />} {play ? 'Pausar' : 'Reproducir'}
                </button>
              </div>
              <div className="fm-mapa">
                <MapContainer center={CENTRO_SJL} zoom={14} className={`fm-mapa-in${oscuro ? ' oscuro' : ''}`} zoomControl={false}>
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} attribution="&copy; OpenStreetMap" />
                  <Encuadre puntos={encuadre} />
                  {f.rutas.filter((r) => r.estado !== 'REEMPLAZADO').map((r) => (
                    <Polyline key={r.id} positions={Array.isArray(r.geometria) ? r.geometria : []} pathOptions={{ color: '#3346c8', weight: 3, opacity: 0.35, dashArray: '6 6' }} />
                  ))}
                  {rec.length > 1 && <Polyline positions={rec.map((p) => [p.lat, p.lng])} pathOptions={{ color: '#94a3b8', weight: 3, opacity: 0.5 }} />}
                  {recorridoHasta.length > 1 && <Polyline positions={recorridoHasta} pathOptions={{ color: '#3346c8', weight: 4, opacity: 0.9 }} />}
                  {f.rutas.filter((r) => r.estado !== 'REEMPLAZADO').flatMap((r) => r.paradas.map((s) => (
                    <CircleMarker key={`${r.id}-${s.orden}`} center={[s.lat, s.lng]} radius={6} pathOptions={{ color: '#fff', weight: 2, fillColor: s.hecha ? '#15803d' : '#94a3b8', fillOpacity: 1 }}>
                      <Tooltip>{`Punto ${s.orden}: ${s.hecha ? (s.reporte === 'NOVEDAD' ? 'novedad' : 'visitado') : 'pendiente'}`}</Tooltip>
                    </CircleMarker>
                  )))}
                  {f.incidencias.filter((i) => (i.lat ?? null) !== null).map((i, k) => (
                    <CircleMarker key={i.id} center={[i.lat, i.lng]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: '#ea580c', fillOpacity: 1 }}>
                      <Tooltip permanent direction="center" className="fm-num-tip">{k + 1}</Tooltip>
                    </CircleMarker>
                  ))}
                  {punto && <CircleMarker center={[punto.lat, punto.lng]} radius={7} pathOptions={{ color: '#fff', weight: 3, fillColor: '#111827', fillOpacity: 1 }} />}
                </MapContainer>
              </div>
              <div className="fm-linea">
                <small>Línea de tiempo</small>
                <input type="range" min={0} max={1000} value={Math.round(t * 1000)} onChange={(e) => { setPlay(false); setT(Number(e.target.value) / 1000); }} disabled={rec.length < 2} aria-label="Línea de tiempo" />
                <small>{rec.length ? `${fmtHora(rec[0].t)} → ${fmtHora(rec[idx].t)}` : 'Sin GPS ese día'}</small>
              </div>
            </div>
          </div>

          <div className="fm-grid2 inferior">
            <div className="fm-card">
              <div className="fm-card-head"><h3>Últimos 14 días</h3><small className="fm-leyenda"><i className="naranja" /> Incidencias <i className="azul" /> Km recorridos</small></div>
              <div className="fm-barras">
                {f.ultimos_14.map((d) => (
                  <div key={d.fecha} className={`fm-dia${d.fecha === f.fecha ? ' hoy' : ''}`} title={`${fmtDia(d.fecha)}: ${d.incidencias} incidencias, ${d.km ?? '-'} km`}>
                    <div className="fm-par">
                      <span className="naranja" style={{ height: `${(100 * d.incidencias) / max14}%` }} />
                      <span className="azul" style={{ height: `${(100 * (d.km ?? 0)) / maxKm}%` }} />
                    </div>
                    <small>{d.fecha === hoyLima() ? 'Hoy' : fmtDia(d.fecha)}</small>
                  </div>
                ))}
              </div>
            </div>

            <div className="fm-card">
              <div className="fm-card-head">
                <h3>Tripulación y unidad</h3>
                {puedeEditar && !editar && (
                  <button className="cdp-btn mini" onClick={() => setEditar({ placa: veh.placa ?? '', modelo: veh.modelo ?? '', odometro_km: veh.odometro_km ?? '', proximo_mantenimiento_km: veh.proximo_mantenimiento_km ?? '', bodycam: veh.bodycam ?? '' })}>
                    <PiPencilSimple size={13} /> Editar
                  </button>
                )}
              </div>
              {!editar && (
                <>
                  {f.tripulacion ? (
                    <>
                      <div className="fm-persona"><span className="fm-avatar">{iniciales(f.tripulacion.conductor)}</span><div><b>{f.tripulacion.conductor}</b><small>Conductor · inició {fmtHora(f.tripulacion.inicio)}{f.tripulacion.fin ? `, terminó ${fmtHora(f.tripulacion.fin)}` : ''}</small></div></div>
                      <div className="fm-persona"><span className="fm-avatar b">{iniciales(f.tripulacion.acompanante ?? '?')}</span><div><b>{f.tripulacion.acompanante ?? 'Sin registrar'}</b><small>Sereno acompañante</small></div></div>
                    </>
                  ) : <p className="cdp-muted">Nadie inició turno con la app en esta móvil ese día.</p>}
                  <div className="fm-mant">
                    <div className="fm-mant-head"><span><PiWrench size={13} /> Próximo mantenimiento</span><b>{veh.proximo_mantenimiento_km ? `${veh.proximo_mantenimiento_km.toLocaleString('es-PE')} km` : 'Sin dato'}</b></div>
                    {pctMant !== null && <div className="fm-meter"><i style={{ width: `${pctMant}%` }} className={veh.faltan_km < 2000 ? 'alerta' : ''} /></div>}
                    {veh.faltan_km !== null && <small className={veh.faltan_km < 2000 ? 'fm-alerta' : 'cdp-muted'}>{veh.faltan_km > 0 ? `Faltan ${veh.faltan_km.toLocaleString('es-PE')} km${veh.faltan_km < 2000 ? ': programar en taller' : ''}` : 'Mantenimiento vencido'}</small>}
                  </div>
                  <div className="fm-dato"><span><PiVideoCamera size={13} /> Bodycam vinculada</span><b>{veh.bodycam ?? '-'}</b></div>
                  <div className="fm-dato">
                    <span>{f.movil.minutos_sin_reporte !== null && f.movil.minutos_sin_reporte <= 10 ? <PiCellSignalFull size={13} /> : <PiCellSignalSlash size={13} />} GPS {f.movil.fuente_gps === 'APP' ? 'de la tablet' : 'de la radio'}</span>
                    <b className={f.movil.minutos_sin_reporte !== null && f.movil.minutos_sin_reporte <= 10 ? 'ok-txt' : 'fm-alerta'}>
                      {f.movil.minutos_sin_reporte === null ? 'Sin datos' : f.movil.minutos_sin_reporte <= 10 ? 'Señal buena' : `Sin señal hace ${f.movil.minutos_sin_reporte} min`}
                    </b>
                  </div>
                  {puedeEditar && (
                    <div className="fm-mensaje">
                      <PiChatText size={15} />
                      <input placeholder={`Mensaje a la app de ${f.movil.codigo}`} maxLength={300} value={mensaje} onChange={(e) => setMensaje(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') enviarMensaje(); }} />
                      <button className="cdp-icon-btn" aria-label="Enviar mensaje" disabled={!mensaje.trim()} onClick={enviarMensaje}><PiPaperPlaneRight size={15} /></button>
                    </div>
                  )}
                </>
              )}
              {editar && (
                <div className="fm-editar">
                  <label className="cdp-field">Placa<input value={editar.placa} maxLength={15} onChange={(e) => setEditar((x) => ({ ...x, placa: e.target.value }))} /></label>
                  <label className="cdp-field">Modelo<input value={editar.modelo} maxLength={60} placeholder="Toyota Hilux 4x4" onChange={(e) => setEditar((x) => ({ ...x, modelo: e.target.value }))} /></label>
                  <label className="cdp-field">Odómetro actual (lectura del tablero, km)<input type="number" min={0} value={editar.odometro_km} onChange={(e) => setEditar((x) => ({ ...x, odometro_km: e.target.value, odometro_cambiado: true }))} />
                    <small>Desde esta lectura se suma lo que recorre por GPS.</small></label>
                  <label className="cdp-field">Próximo mantenimiento (km)<input type="number" min={0} value={editar.proximo_mantenimiento_km} onChange={(e) => setEditar((x) => ({ ...x, proximo_mantenimiento_km: e.target.value }))} /></label>
                  <label className="cdp-field">Bodycam vinculada<input value={editar.bodycam} maxLength={60} onChange={(e) => setEditar((x) => ({ ...x, bodycam: e.target.value }))} /></label>
                  <div className="cdp-row">
                    <button className="cdp-btn primario" onClick={guardar}><PiFloppyDisk size={14} /> Guardar</button>
                    <button className="cdp-btn" onClick={() => setEditar(null)}><PiX size={14} /> Cancelar</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default FichaMovil;
