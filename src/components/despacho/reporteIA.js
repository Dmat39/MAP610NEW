// Reporte de estado de la IA de delitos (para imprimir o guardar como PDF, y en CSV).
// Recibe lo mismo que devuelve despacho/aprendizaje-ia. No depende de React.
const AZAR = 10;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
const TURNO = { MANANA: 'Mañana (6-14 h)', TARDE: 'Tarde (14-22 h)', NOCHE: 'Noche (22-6 h)' };
const TIPOS = [['TURNO', 'Por turno'], ['DIA', 'Por día'], ['SEMANA', 'Por semana']];

const nada = (v) => v === null || v === undefined;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (v, dec = 1) => (nada(v) ? '—' : Number(v).toLocaleString('es-PE', { maximumFractionDigits: dec }));
const fecha = (s) => { const [a, m, d] = String(s).slice(0, 10).split('-'); return `${Number(d)} ${MESES[Number(m) - 1]} ${a}`; };
const hora = (s) => String(s).slice(11, 16);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : null);
const veces = (p, azar = AZAR) => (nada(p) || !azar ? '—' : `${num(p / azar)}×`);

const ventana = (v) => {
  if (v.tipo === 'TURNO') return `Turno ${TURNO[v.turno] ?? v.turno} · ${fecha(v.inicio)}`;
  if (v.tipo === 'DIA') return `Día ${fecha(v.inicio)}`;
  return `Semana ${fecha(v.inicio)} al ${fecha(v.fin)}`;
};

// Barra horizontal: el valor de la IA y una marca en el azar
const barra = (p, azar = AZAR, max = 50) => {
  if (nada(p)) return '<div class="bar"></div>';
  const w = Math.min(100, (100 * p) / max);
  return `<div class="bar"><i style="width:${w}%"></i><em style="left:${(100 * azar) / max}%"></em></div>`;
};

const CSS = `
  @page { size: A4; margin: 14mm 13mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #1f2937; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  h1 { font-size: 19pt; margin: 0 0 2px; color: #0f172a; }
  h2 { font-size: 12.5pt; color: #0f172a; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 3px; margin: 20px 0 8px; page-break-after: avoid; }
  .sub { color: #64748b; font-size: 10pt; }
  .franja { height: 4px; background: #2563eb; margin: 10px 0 14px; border-radius: 2px; }
  .hero { display: flex; gap: 18px; align-items: center; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 18px; background: #f8fafc; page-break-inside: avoid; }
  .hero .n { white-space: nowrap; font-size: 34pt; font-weight: 700; color: #1d4ed8; line-height: 1; }
  .hero p { margin: 0; }
  .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 10px; }
  .tile { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; page-break-inside: avoid; }
  .tile span { color: #64748b; font-size: 9pt; display: block; }
  .tile b { font-size: 17pt; color: #0f172a; }
  .tile small { color: #64748b; display: block; font-size: 8.5pt; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; font-size: 9.5pt; page-break-inside: auto; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 4px 6px; text-align: left; vertical-align: middle; }
  th { background: #f1f5f9; font-weight: 600; color: #334155; }
  td.r, th.r { text-align: right; font-variant-numeric: tabular-nums; }
  tr { page-break-inside: avoid; }
  .bar { position: relative; height: 10px; background: #eef2f7; border-radius: 2px; min-width: 120px; }
  .bar i { position: absolute; left: 0; top: 0; bottom: 0; background: #2563eb; border-radius: 0 4px 4px 0; }
  .bar em { position: absolute; top: -3px; bottom: -3px; width: 2px; background: #475569; }
  .nota { color: #64748b; font-size: 9pt; }
  .prov { color: #b45309; font-size: 8.5pt; }
  .ok { color: #15803d; font-weight: 600; }
  ul { margin: 4px 0 4px 18px; padding: 0; }
  li { margin: 2px 0; }
  .pie { margin-top: 18px; color: #94a3b8; font-size: 8.5pt; border-top: 1px solid #e2e8f0; padding-top: 6px; }
`;

/**
 * HTML completo del reporte.
 * @param {object} d respuesta de aprendizaje-ia
 * @param {{dias?: number, generado?: Date, mejoras?: string[]}} op
 */
export function htmlReporteIA(d, { dias = 30, generado = new Date(), mejoras = [] } = {}) {
  const pv = d?.por_ventana ?? {};
  const base = pv.DIA?.delitos_reales ? pv.DIA : pv.TURNO;
  const p = base?.pct_en_10pct_celdas;
  const ultimas = d?.ultimas ?? [];
  const revisadas = ultimas.filter((v) => v.evaluado);
  const enCurso = ultimas.filter((v) => !v.evaluado);
  const semanas = d?.por_semana ?? [];
  const hist = d?.historial_recalibracion ?? [];
  const gen = generado.toLocaleString('es-PE', { dateStyle: 'long', timeStyle: 'short' });
  const periodo = dias >= 365 ? 'último año' : `últimos ${dias} días`;

  const filasVentana = TIPOS.map(([k, t]) => {
    const x = pv[k];
    if (!x?.ventanas_evaluadas) return `<tr><td>${t}</td><td colspan="6" class="nota">Aún sin resultados revisados</td></tr>`;
    const err = x.esperados ? Math.round((100 * (x.delitos_reales - x.esperados)) / x.esperados) : null;
    return `<tr><td><b>${t}</b></td><td class="r">${x.ventanas_evaluadas}</td><td class="r">${x.delitos_reales}</td>
      <td class="r">${num(x.esperados)}${nada(err) ? '' : ` <span class="nota">(${err > 0 ? '+' : ''}${err} %)</span>`}</td>
      <td class="r">${num(x.pct_en_5pct_celdas)} % <span class="nota">vs 5 %</span></td>
      <td class="r"><b>${num(x.pct_en_10pct_celdas)} %</b> <span class="nota">vs 10 %</span></td>
      <td class="r">${num(x.pct_en_20_zonas)} % <span class="nota">vs ${num(x.azar_20_zonas)} %</span></td></tr>`;
  }).join('');

  const barrasVentana = TIPOS.map(([k, t]) => {
    const x = pv[k];
    return `<tr><td style="width:22%">${t}</td><td>${barra(x?.pct_en_10pct_celdas)}</td><td class="r" style="width:16%"><b>${num(x?.pct_en_10pct_celdas)} %</b></td><td class="r" style="width:14%">${veces(x?.pct_en_10pct_celdas)}</td></tr>`;
  }).join('');

  const filasSemana = semanas.map((s) => `<tr><td>Semana del ${fecha(s.semana)}</td><td class="r">${s.dias}</td><td class="r">${s.delitos_reales}</td><td class="r">${s.en_10pct}</td>
    <td>${barra(s.pct_en_10pct_celdas)}</td><td class="r"><b>${num(s.pct_en_10pct_celdas)} %</b></td></tr>`).join('');

  const filasAjuste = hist.slice(0, 10).map((h) => `<tr><td>${fecha(h.fecha)} ${hora(h.fecha)}</td>
    <td class="r">${num(100 * h.score_anteriores)} %</td><td class="r">${num(100 * h.score_mejor)} %</td>
    <td class="r">${num(100 * (h.capturas_mejor?.top10 ?? null))} %</td>
    <td>${h.cambio ? '<span class="ok">Cambió a la mejor</span>' : 'Mantuvo la actual'}</td></tr>`).join('');

  const filasUltimas = revisadas.slice(0, 40).map((v) => {
    const pp = pct(v.en_10pct, v.reales);
    return `<tr><td>${esc(ventana(v))}${v.definitivo ? '' : ' <span class="prov">provisional</span>'}</td>
      <td class="r">${num(v.esperados)}</td><td class="r">${v.reales}</td><td class="r">${v.en_10pct}</td><td class="r">${v.en_zonas}</td>
      <td class="r"><b>${nada(pp) ? '—' : `${pp} %`}</b></td></tr>`;
  }).join('');

  const filasCurso = enCurso.map((v) => `<li>${esc(ventana(v))}: espera unos <b>${num(v.esperados)} delitos</b>.</li>`).join('');

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Estado de la IA de delitos - ${esc(fecha(generado.toISOString()))}</title><style>${CSS}</style></head><body>
<h1>Estado de la IA de delitos</h1>
<div class="sub">Motor predictivo del Centro de Despacho · Reporte del ${esc(gen)} · Período: ${periodo}</div>
<div class="franja"></div>

<div class="hero">
  <div class="n">${nada(p) ? '—' : `${Math.round(p)} %`}</div>
  <p>${base?.delitos_reales
    ? `De <b>${base.delitos_reales} delitos reales</b>, el <b>${Math.round(p)} %</b> ocurrió en el <b>10 % del distrito</b> que la IA marcó como más peligroso.
       Al azar sería 10 %: la IA acierta <b>${veces(p)}</b> lo que acertaría el azar.`
    : 'La IA ya registra sus pronósticos; todavía no hay resultados revisados en este período.'}</p>
</div>
<div class="tiles">
  <div class="tile"><span>Funcionando desde</span><b>${d?.parametros_desde ? esc(fecha(d.parametros_desde)) : '—'}</b><small>con la forma de calcular actual</small></div>
  <div class="tile"><span>Último ajuste nocturno</span><b>${d?.ultima_recalibracion ? esc(fecha(d.ultima_recalibracion)) : '—'}</b><small>${d?.ultima_recalibracion ? `a las ${hora(d.ultima_recalibracion)}` : ''}</small></div>
  <div class="tile"><span>Resultados revisados</span><b>${revisadas.length}</b><small>${revisadas.filter((v) => v.definitivo).length} definitivos, ${revisadas.filter((v) => !v.definitivo).length} provisionales</small></div>
</div>
${d?.error ? `<p class="prov">Aviso del motor: ${esc(d.error)}</p>` : ''}

<h2>Porcentaje de acierto</h2>
<p>Delitos que cayeron en el 10 % de zonas marcadas por la IA. La línea gris es el azar (10 %).</p>
<table>${barrasVentana}</table>
<table>
  <tr><th>Ventana</th><th class="r">Revisados</th><th class="r">Delitos reales</th><th class="r">Esperados por la IA</th><th class="r">En 5 % de zonas</th><th class="r">En 10 % de zonas</th><th class="r">En 20 zonas top</th></tr>
  ${filasVentana}
</table>
<p class="nota">"Esperados" es cuántos delitos calculó la IA antes de empezar; entre paréntesis, cuánto se alejó lo real de lo esperado.
Cada zona es una celda del mapa del distrito; "20 zonas top" son las 20 celdas de mayor riesgo.</p>

${semanas.length ? `<h2>Cómo mejora semana a semana</h2>
<table><tr><th>Semana</th><th class="r">Días</th><th class="r">Delitos</th><th class="r">En zonas marcadas</th><th>Acierto (gris = azar)</th><th class="r">%</th></tr>${filasSemana}</table>` : ''}

<h2>Cómo está aprendiendo</h2>
<ul>
  <li><b>Pronostica</b>: al empezar cada turno, día y semana marca las zonas con más riesgo y calcula cuántos delitos espera.</li>
  <li><b>Se califica</b>: al terminar cuenta los delitos reales (incidencias delictivas registradas por la central) y cuántos cayeron en sus zonas. Lo vuelve a calificar 48 h después, porque muchas incidencias se registran tarde.</li>
  <li><b>Se ajusta cada noche</b>: prueba varias formas de calcular el riesgo sobre las últimas 8 semanas y se queda con la que más acierta. Solo cambia si la nueva es mejor.</li>
</ul>
${filasAjuste ? `<table><tr><th>Ajuste</th><th class="r">Acierto forma actual</th><th class="r">Acierto mejor probada</th><th class="r">Mejor en 10 % zonas</th><th>Resultado</th></tr>${filasAjuste}</table>
<p class="nota">"Acierto" es una nota que combina el 5 %, el 10 % y las 20 zonas en la prueba de 8 semanas.</p>` : ''}

${filasCurso ? `<h2>En curso ahora</h2><ul>${filasCurso}</ul>` : ''}

${filasUltimas ? `<h2>Últimos resultados</h2>
<table><tr><th>Ventana</th><th class="r">Esperados</th><th class="r">Reales</th><th class="r">En 10 %</th><th class="r">En 20 zonas</th><th class="r">Acierto</th></tr>${filasUltimas}</table>
<p class="nota">"Provisional": aún puede subir porque faltan incidencias por registrar; se vuelve definitivo a las 48 h.</p>` : ''}

<h2>Cómo leer este reporte</h2>
<ul>
  <li>En San Juan de Lurigancho se registran pocos delitos por turno (entre 0 y 8). Un turno suelto puede salir 0 % o 100 % por casualidad: lo que vale es el promedio de varias semanas.</li>
  <li>Más de 20 % ya es el doble del azar; alrededor de 30 % es el triple.</li>
</ul>
${mejoras.length ? `<h2>Mejoras propuestas</h2><ul>${mejoras.map((m) => `<li>${m}</li>`).join('')}</ul>` : ''}
<div class="pie">Generado desde el Centro de Despacho · Datos del motor predictivo (aprendizaje-ia, ${periodo}).</div>
</body></html>`;
}

/** Abre el reporte en una ventana nueva y lanza la impresión (Guardar como PDF). */
export function imprimirReporteIA(d, dias) {
  const w = window.open('', '_blank');
  if (!w) throw new Error('El navegador bloqueó la ventana del reporte; permite las ventanas emergentes.');
  w.document.open();
  w.document.write(htmlReporteIA(d, { dias }));
  w.document.close();
  w.onload = () => { w.focus(); w.print(); };
}

/** Descarga los resultados revisados en CSV (abre en Excel). */
export function descargarCsvIA(d) {
  const cab = ['tipo', 'turno', 'inicio', 'fin', 'estado', 'esperados', 'reales', 'en_10pct', 'en_20_zonas', 'acierto_pct'];
  const filas = (d?.ultimas ?? []).map((v) => [
    v.tipo, v.turno ?? '', v.inicio, v.fin,
    !v.evaluado ? 'en curso' : v.definitivo ? 'definitivo' : 'provisional',
    nada(v.esperados) ? '' : String(v.esperados).replace('.', ','),
    v.reales ?? '', v.en_10pct ?? '', v.en_zonas ?? '', pct(v.en_10pct, v.reales) ?? '',
  ]);
  const csv = '﻿' + [cab, ...filas].map((f) => f.join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `ia_delitos_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
