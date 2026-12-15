import { useCallback, useEffect, useState } from 'react';
import * as api from '../../services/patrullajeService';
import { descargarCsvIA, imprimirReporteIA } from './reporteIA';

// Precisión de la IA de delitos: el motor predictivo marca el 10 % del distrito con más riesgo
// al empezar cada turno, día y semana, y al terminar cuenta cuántos delitos reales cayeron ahí.
const AZAR = 10;
const nada = (v) => v === null || v === undefined;
const TURNO = { MANANA: 'Turno mañana', TARDE: 'Turno tarde', NOCHE: 'Turno noche' };
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

const fecha = (s) => { const [a, m, d] = s.slice(0, 10).split('-'); return `${Number(d)} ${MESES[Number(m) - 1]}${a !== String(new Date().getFullYear()) ? ` ${a}` : ''}`; };
const pct = (a, b) => (b ? Math.round((100 * a) / b) : null);
const veces = (p) => (nada(p) ? null : (p / AZAR).toLocaleString('es-PE', { maximumFractionDigits: 1 }));
const tono = (p) => (nada(p) ? '' : p >= 2 * AZAR ? 'pia-bien' : p > AZAR ? 'pia-medio' : 'pia-bajo');

const nombreVentana = (v) => {
  if (v.tipo === 'TURNO') return `${TURNO[v.turno] ?? v.turno} · ${fecha(v.inicio)}`;
  if (v.tipo === 'DIA') return `Día ${fecha(v.inicio)}`;
  return `Semana del ${fecha(v.inicio)}`;
};

function Bloque({ titulo, d }) {
  const p = d?.pct_en_10pct_celdas;
  return (
    <div className={`pia-bloque ${tono(p)}`}>
      <span>{titulo}</span>
      <b>{nada(p) ? '—' : `${Math.round(p)} %`}</b>
      <small>{d?.ventanas_evaluadas ? `${d.delitos_reales} delitos en ${d.ventanas_evaluadas} revisados` : 'Aún sin revisar'}</small>
    </div>
  );
}

export default function PrecisionIA() {
  const [dias, setDias] = useState(30);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try { setDatos(await api.obtenerAprendizajeIA(dias)); setError(''); }
    catch (e) { setError(e?.message || 'El motor predictivo no responde'); }
    finally { setCargando(false); }
  }, [dias]);

  useEffect(() => { cargar(); const t = setInterval(cargar, 5 * 60 * 1000); return () => clearInterval(t); }, [cargar]);

  const pv = datos?.por_ventana ?? {};
  // Resumen general: los días (no se solapan) o, si aún no hay, los turnos
  const base = pv.DIA?.delitos_reales ? pv.DIA : pv.TURNO;
  const p = base?.pct_en_10pct_celdas;
  const ultimas = datos?.ultimas ?? [];
  const enCurso = ultimas.filter((v) => !v.evaluado && v.tipo === 'TURNO')[0];
  const revisadas = ultimas.filter((v) => v.evaluado).slice(0, 12);
  const semanas = datos?.por_semana ?? [];
  const ajuste = datos?.historial_recalibracion?.[0];

  return (
    <div className="fm-card pia">
      <div className="fm-card-head">
        <h3>Precisión de la IA de delitos</h3>
        <div className="cdp-row" style={{ gap: 6 }}>
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))} title="Período a revisar">
            {[[7, '7 días'], [30, '30 días'], [90, '3 meses'], [365, '1 año']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
          <button className="cdp-btn" onClick={cargar} disabled={cargando}>{cargando ? '…' : 'Actualizar'}</button>
          <button className="cdp-btn" disabled={!datos} title="Abre el reporte de estado para imprimir o guardar como PDF"
            onClick={() => { try { imprimirReporteIA(datos, dias); } catch (e) { setError(e.message); } }}>Reporte PDF</button>
          <button className="cdp-btn" disabled={!datos} title="Resultados de cada turno, día y semana (abre en Excel)" onClick={() => descargarCsvIA(datos)}>CSV</button>
        </div>
      </div>

      {error && <p className="cdp-muted">No se pudo leer la IA: {error}. Revisa que la ventana "2 - MODELO PREDICTIVO" esté abierta.</p>}

      {datos && (
        <>
          <p className="pia-frase">
            {base?.delitos_reales
              ? <>De <b>{base.delitos_reales} delitos reales</b>, el <b className={tono(p)}>{Math.round(p)} %</b> ocurrió en el 10 % del distrito que la IA marcó como más peligroso.
                  {' '}Al azar sería {AZAR} %: la IA acierta <b>{veces(p)} veces más</b> que el azar.</>
              : <>La IA ya está registrando sus pronósticos. El primer resultado aparece cuando termine el primer turno.</>}
          </p>

          <div className="pia-bloques">
            <Bloque titulo="Por turno" d={pv.TURNO} />
            <Bloque titulo="Por día" d={pv.DIA} />
            <Bloque titulo="Por semana" d={pv.SEMANA} />
          </div>

          {enCurso && (
            <p className="pia-encurso">
              <b>Ahora:</b> {nombreVentana(enCurso)} — la IA espera unos <b>{enCurso.esperados.toLocaleString('es-PE', { maximumFractionDigits: 1 })} delitos</b> y vigila sus zonas marcadas.
            </p>
          )}

          {semanas.length > 0 && (
            <>
              <h4 className="pia-sub">Cómo mejora semana a semana</h4>
              <div className="pia-semanas">
                {semanas.map((s) => (
                  <div key={s.semana} className="pia-semana" title={`${s.en_10pct} de ${s.delitos_reales} delitos en zonas marcadas (${s.dias} días revisados)`}>
                    <span>{fecha(s.semana)}</span>
                    <div className="pia-barra">
                      <i className={tono(s.pct_en_10pct_celdas)} style={{ width: `${Math.min(100, s.pct_en_10pct_celdas ?? 0)}%` }} />
                      <em style={{ left: `${AZAR}%` }} title="Azar (10 %)" />
                    </div>
                    <b>{nada(s.pct_en_10pct_celdas) ? '—' : `${Math.round(s.pct_en_10pct_celdas)} %`}</b>
                  </div>
                ))}
              </div>
            </>
          )}

          <h4 className="pia-sub">Últimos resultados</h4>
          {revisadas.length === 0 && <p className="cdp-muted">Todavía no termina ningún turno revisado.</p>}
          <ul className="pia-lista">
            {revisadas.map((v) => {
              const pp = pct(v.en_10pct, v.reales);
              return (
                <li key={`${v.tipo}-${v.inicio}`}>
                  <span>{nombreVentana(v)}{!v.definitivo && <small className="pia-prov" title="Puede subir: algunas incidencias se registran tarde. La nota definitiva se pone 2 días después."> provisional</small>}</span>
                  <span className="cdp-muted">
                    {v.reales === 0 ? 'sin delitos' : `${v.en_10pct} de ${v.reales} delito${v.reales === 1 ? '' : 's'} en zonas marcadas`}
                  </span>
                  <b className={tono(pp)}>{nada(pp) ? '—' : `${pp} %`}</b>
                </li>
              );
            })}
          </ul>

          <p className="cdp-muted pia-pie">
            Cada noche la IA prueba otras formas de calcular el riesgo con las últimas 8 semanas y se queda con la que acierta más.
            {ajuste && <> Último ajuste: {fecha(ajuste.fecha)} — {ajuste.cambio ? 'mejoró y cambió su forma de calcular.' : 'mantuvo la que tenía (ya era la mejor).'}</>}
            {' '}Cada resultado se califica primero al terminar (provisional) y otra vez 2 días después, cuando ya se registraron las incidencias atrasadas.
            {' '}Hay pocos delitos por turno: un turno suelto puede salir alto o bajo; lo que vale es el promedio de varias semanas.
          </p>
        </>
      )}
    </div>
  );
}
