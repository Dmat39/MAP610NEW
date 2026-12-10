// Mapa en vivo: a la izquierda las móviles en turno (contadores por estado, buscador y filtros);
// a la derecha la móvil elegida (placa, tripulación, indicadores, incidencias de 7 días y su ruta inteligente).
import { useEffect, useMemo, useState } from 'react';
import {
  PiMagnifyingGlass, PiArrowClockwise, PiPushPin, PiPushPinSlash, PiMapPinPlus, PiSiren, PiChatText,
  PiPaperPlaneRight, PiArrowRight, PiX, PiCaretLeft, PiCaretRight,
} from 'react-icons/pi';
import { IconoVehiculo } from '../mapa/simbolos';
import { fmtHora, fmtCrono, segDesde, hoyLima } from './util';
import * as api from '../../services/patrullajeService';

export const ESTADOS_MOVIL = {
  PATRULLANDO: { label: 'Patrullando', color: '#3346c8' },
  EN_INCIDENCIA: { label: 'En incidencia', color: '#ea580c' },
  EN_BASE: { label: 'En base', color: '#64748b' },
  SIN_SENAL: { label: 'Sin señal', color: '#dc2626' },
};
export const estadoMovil = (m) => (m.despacho_abierto ? 'EN_INCIDENCIA' : m.fuera_servicio ? 'EN_BASE' : !m.en_linea ? 'SIN_SENAL' : 'PATRULLANDO');
/** "En turno": con GPS, con la app, con ruta o despacho, o que reportó en las últimas 3 h (si no, es una radio apagada). */
export const enTurno = (m) => m.en_linea || !!m.app || !!m.ruta || !!m.despacho_abierto || (m.minutos_sin_reporte ?? Infinity) <= 180;

export const MovilesTurno = ({ moviles, despachos, unidadSel, onSelect, onOcultar }) => {
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState('TODAS');
  const [jur, setJur] = useState('');
  const turno = useMemo(() => moviles.filter(enTurno), [moviles]);
  const cuenta = useMemo(() => {
    const c = { PATRULLANDO: 0, EN_INCIDENCIA: 0, EN_BASE: 0, SIN_SENAL: 0 };
    turno.forEach((m) => { c[estadoMovil(m)]++; });
    return c;
  }, [turno]);
  const hoy = hoyLima();
  const incHoy = useMemo(() => {
    const out = new Map();
    for (const d of despachos) {
      if (d.resource_type !== 'MOVIL' || d.status === 'CANCELADO') continue;
      if (new Date(d.assigned_at).toLocaleDateString('en-CA', { timeZone: 'America/Lima' }) !== hoy) continue;
      out.set(d.unit_issi, (out.get(d.unit_issi) ?? 0) + 1);
    }
    return out;
  }, [despachos, hoy]);
  const jurs = useMemo(() => [...new Set(turno.map((m) => m.jurisdiccion?.nombre).filter(Boolean))].sort(), [turno]);
  const texto = q.trim().toUpperCase();
  const lista = turno
    .filter((m) => filtro === 'TODAS' || estadoMovil(m) === filtro)
    .filter((m) => !jur || m.jurisdiccion?.nombre === jur)
    .filter((m) => !texto || m.codigo.toUpperCase().includes(texto) || String(m.app?.usuario ?? '').toUpperCase().includes(texto) || m.issi.includes(texto))
    .sort((a, b) => Object.keys(ESTADOS_MOVIL).indexOf(estadoMovil(a)) - Object.keys(ESTADOS_MOVIL).indexOf(estadoMovil(b)) || a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
  return (
    <aside className="mv-izq">
      <div className="mv-head">
        <div><h3>Móviles en turno</h3><small>{turno.length} unidades</small></div>
        {onOcultar && <button className="cdp-icon-btn" title="Ocultar panel" aria-label="Ocultar panel" onClick={onOcultar}><PiCaretLeft size={14} /></button>}
      </div>
      <div className="mv-contadores">
        {Object.entries(ESTADOS_MOVIL).map(([k, e]) => (
          <button key={k} className={`mv-cont${filtro === k ? ' on' : ''}`} style={{ '--c': e.color }} onClick={() => setFiltro(filtro === k ? 'TODAS' : k)}>
            <b>{cuenta[k]}</b><span>{e.label}</span>
          </button>
        ))}
      </div>
      <label className="mv-buscar"><PiMagnifyingGlass size={14} />
        <input placeholder="Móvil, conductor o ISSI" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar móvil" />
      </label>
      <div className="ria-chips filtros">
        <button className={filtro === 'TODAS' ? 'on' : ''} onClick={() => setFiltro('TODAS')}>Todas {turno.length}</button>
        {Object.entries(ESTADOS_MOVIL).map(([k, e]) => <button key={k} className={filtro === k ? 'on' : ''} onClick={() => setFiltro(k)}>{e.label} {cuenta[k]}</button>)}
      </div>
      <select className="mv-jur" value={jur} onChange={(e) => setJur(e.target.value)} aria-label="Jurisdicción">
        <option value="">Todas las jurisdicciones</option>
        {jurs.map((j) => <option key={j} value={j}>{j}</option>)}
      </select>
      <div className="mv-lista">
        {!lista.length && <p className="cdp-empty">Ninguna móvil con ese filtro.</p>}
        {lista.map((m) => {
          const e = ESTADOS_MOVIL[estadoMovil(m)];
          return (
            <button key={m.issi} className={`mv-item${unidadSel === `MOVIL:${m.issi}` ? ' sel' : ''}`} style={{ '--c': e.color }} onClick={() => onSelect(m)}>
              <span className="mv-ico"><IconoVehiculo subtipo={m.subtipo} size={16} /></span>
              <span className="mv-txt">
                <b>{m.codigo}</b>
                <small>{m.app?.usuario ?? (m.fuente_gps === 'RADIO' ? 'Radio TETRA' : 'Sin app')}</small>
                <small className="mv-est">{e.label}{m.jurisdiccion ? ` · ${m.jurisdiccion.nombre}` : ''}</small>
              </span>
              <span className="mv-inc"><b>{incHoy.get(m.issi) ?? 0}</b><small>incid. hoy</small></span>
            </button>
          );
        })}
      </div>
    </aside>
  );
};

export const PanelMovil = ({ movil, plan, despacho, cfgRecalculo, ahora, puede, avisar, onCerrar, onFicha, onRutas, onDespachar, onCambio, onOcultar }) => {
  const [f, setF] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [verMsg, setVerMsg] = useState(false);
  const [ocupado, setOcupado] = useState('');
  useEffect(() => {
    let vivo = true;
    setF(null);
    // Ligera: sin los km de 14 días (responde rápido); se refresca cada minuto
    const cargar = () => fetchLigera(movil.issi).then((x) => { if (vivo) setF(x); }).catch(() => {});
    cargar();
    const t = setInterval(cargar, 60000);
    return () => { vivo = false; clearInterval(t); };
  }, [movil.issi]);

  const e = ESTADOS_MOVIL[estadoMovil(movil)];
  const ind = f?.indicadores;
  const dias7 = (f?.ultimos_14 ?? []).slice(-7);
  const max7 = Math.max(1, ...dias7.map((d) => d.incidencias));
  const hechas = plan ? plan.stops.filter((s) => s.completed_at || s.visited_at).length : 0;
  const desdeRecalc = plan ? segDesde(plan.recalculated_at ?? plan.created_at, ahora) : 0;
  const proximo = plan && cfgRecalculo && !plan.locked && plan.source === 'AUTO' ? Math.max(0, cfgRecalculo * 60 - desdeRecalc) : null;
  const motivoRuta = plan?.stops.find((s) => !(s.completed_at || s.visited_at))?.reason;

  const accion = async (key, fn, ok) => {
    setOcupado(key);
    try { await fn(); avisar(ok); onCambio(); } catch (er) { avisar(er.message, 'error'); } finally { setOcupado(''); }
  };
  const enviar = async () => {
    if (!mensaje.trim()) return;
    try {
      const r = await api.enviarMensajeMovil(movil.issi, mensaje.trim());
      avisar(r.celulares ? `Mensaje enviado a ${movil.codigo}.` : `Mensaje guardado: ${movil.codigo} lo verá al abrir la app.`, r.celulares ? 'ok' : 'alerta');
      setMensaje(''); setVerMsg(false);
    } catch (er) { avisar(er.message, 'error'); }
  };

  return (
    <aside className="mv-der">
      <div className="mv-der-head">
        <small className="cdp-muted">Móvil {movil.codigo}{f?.vehiculo?.modelo ? ` · ${f.vehiculo.modelo}` : ''}</small>
        <span className="mv-head-acc">
          {onOcultar && <button className="cdp-icon-btn" title="Ocultar panel" aria-label="Ocultar panel" onClick={onOcultar}><PiCaretRight size={14} /></button>}
          <button className="cdp-icon-btn" title="Cerrar la móvil" aria-label="Cerrar" onClick={onCerrar}><PiX size={14} /></button>
        </span>
      </div>
      <div className="mv-placa-fila">
        <span className="fm-placa">{f?.vehiculo?.placa || movil.codigo}</span>
        <span className="fm-chip" style={{ '--c': e.color }}>{e.label}</span>
      </div>

      <div className="mv-tripulacion">
        <div className="fm-persona"><span className="fm-avatar">{(f?.tripulacion?.conductor ?? movil.app?.usuario ?? '?').slice(0, 2).toUpperCase()}</span>
          <div><b>{f?.tripulacion?.conductor ?? movil.app?.usuario ?? 'Sin conductor con app'}</b><small>{f?.tripulacion ? `Conductor · en turno desde ${fmtHora(f.tripulacion.inicio)}` : 'Sin turno en la app'}</small></div>
          {puede.anular && <button className="cdp-icon-btn" title="Mensaje a la app" aria-label="Mensaje" onClick={() => setVerMsg((v) => !v)}><PiChatText size={15} /></button>}
        </div>
        {f?.tripulacion?.acompanante && (
          <div className="fm-persona"><span className="fm-avatar b">{f.tripulacion.acompanante.slice(0, 2).toUpperCase()}</span><div><b>{f.tripulacion.acompanante}</b><small>Sereno acompañante</small></div></div>
        )}
        {verMsg && (
          <div className="fm-mensaje">
            <input autoFocus placeholder={`Mensaje a ${movil.codigo}`} maxLength={300} value={mensaje} onChange={(ev) => setMensaje(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') enviar(); }} />
            <button className="cdp-icon-btn" aria-label="Enviar" disabled={!mensaje.trim()} onClick={enviar}><PiPaperPlaneRight size={15} /></button>
          </div>
        )}
      </div>

      <div className="mv-datos">
        <div><small>Jurisdicción</small><b>{movil.jurisdiccion?.nombre ?? '-'}</b></div>
        <div><small>Odómetro</small><b>{(f?.vehiculo?.odometro_km ?? null) !== null ? `${f.vehiculo.odometro_km.toLocaleString('es-PE')} km` : '-'}</b></div>
        <div><small>Recorrido hoy</small><b>{ind ? `${ind.km} km` : '…'}</b></div>
        <div><small>Incidencias hoy</small><b>{ind ? ind.incidencias : '…'}</b></div>
      </div>

      {despacho && (
        <div className="mv-despacho">
          <PiSiren size={14} /> <span>En {despacho.incident_code ?? 'despacho'}{despacho.incident_corto ? ` · ${despacho.incident_corto}` : ''} desde {fmtHora(despacho.assigned_at)}</span>
        </div>
      )}

      <div className="mv-sec">
        <div className="mv-sec-head"><b>Incidencias · últimos 7 días</b><button className="cdp-link" onClick={onFicha}>Ver historial</button></div>
        <div className="mv-barras7">
          {dias7.map((d, i) => (
            <div key={d.fecha} className={i === dias7.length - 1 ? 'hoy' : ''} title={`${d.fecha}: ${d.incidencias}`}>
              <span style={{ height: `${Math.max(4, (100 * d.incidencias) / max7)}%` }} /><small>{i === dias7.length - 1 ? 'Hoy' : ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'][new Date(`${d.fecha}T12:00:00`).getDay()]}</small>
            </div>
          ))}
          {!dias7.length && <small className="cdp-muted">Cargando…</small>}
        </div>
      </div>

      {plan ? (
        <div className="mv-ruta">
          <div className="mv-sec-head"><b>Ruta {plan.source === 'MANUAL' ? 'manual' : 'inteligente'}</b><small>v{plan.revision ?? 1} · {movil.despacho_abierto ? 'en pausa' : 'activa'}{plan.locked ? ' · fijada' : ''}</small></div>
          {motivoRuta && <p className="mv-ruta-txt">{motivoRuta.split('(')[0]}</p>}
          <div className="mv-ruta-prog">
            <small>{proximo !== null ? `Próximo recálculo ${fmtCrono(proximo)}` : `${hechas} de ${plan.stops.length} puntos hechos`}</small>
            <small>{hechas}/{plan.stops.length}</small>
          </div>
          <div className="ria-barra"><i style={{ width: `${plan.stops.length ? (100 * hechas) / plan.stops.length : 0}%` }} /></div>
          {puede.anular && plan.source === 'AUTO' && (
            <div className="mv-ruta-btns">
              <button className="cdp-btn mini" disabled={!!ocupado} onClick={() => accion('r', () => api.recalcularRuta(plan.id), 'Ruta recalculada.')}><PiArrowClockwise size={12} /> Recalcular</button>
              <button className="cdp-btn mini" disabled={!!ocupado} onClick={() => accion('f', () => api.fijarRuta(plan.id, !plan.locked), plan.locked ? 'Ruta liberada.' : 'Ruta fijada.')}>
                {plan.locked ? <PiPushPinSlash size={12} /> : <PiPushPin size={12} />} {plan.locked ? 'Liberar' : 'Fijar ruta'}
              </button>
              <button className="cdp-btn mini" onClick={onRutas}><PiMapPinPlus size={12} /> Punto manual</button>
            </div>
          )}
          <button className="cdp-link" onClick={onRutas}>Abrir control de rutas <PiArrowRight size={11} /></button>
        </div>
      ) : (
        <div className="mv-ruta vacia"><small className="cdp-muted">Sin ruta de patrullaje en este turno.</small><button className="cdp-link" onClick={onRutas}>Asignar ruta <PiArrowRight size={11} /></button></div>
      )}

      {puede.asignar && (
        <button className="mv-despachar" disabled={!!movil.despacho_abierto} onClick={onDespachar}>
          <PiSiren size={16} /> {movil.despacho_abierto ? 'Ya está en una incidencia' : 'Despachar a incidencia'}
        </button>
      )}
    </aside>
  );
};

const fetchLigera = (issi) => api.obtenerFichaMovilLigera(issi);
