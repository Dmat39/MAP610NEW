import { useEffect, useState } from 'react';
import { Check, Pencil, Plus, RefreshCw, Save, Smartphone, Trash2, Truck, X } from 'lucide-react';
import { asignarRadioMovil, idMovilSinRadio, listarAsignacionesRadio, obtenerRadios, quitarAsignacionRadio } from '../../services/radiosService';
import SearchInput from '../Table/SearchInput';

/**
 * Móviles sin radio TETRA (código APP-xx). Los serenos las agregan desde la app de la móvil cuando su móvil
 * no está en la lista; aquí la central las revisa, corrige el código o las borra si están mal escritas.
 * También se pueden crear desde aquí. En el mapa y en Despacho se ven con el GPS del celular.
 */
const FORM_VACIO = { codigo: '', tipo: 'CAMIONETA', placa: '', notas: '' };
const clave = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const fecha = (v) => (v ? new Date(v).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '—');
// "Registrada desde la app por juan" -> la agregó un sereno; si no, la central
const origen = (m) => (m.notes?.startsWith('Registrada desde la app') ? 'App' : 'Central');

const MovilesSinRadio = () => {
  const [lista, setLista] = useState([]);
  const [codigosConRadio, setCodigosConRadio] = useState(new Set());
  const [cargando, setCargando] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [modal, setModal] = useState(null); // null | { modo: 'nueva' | 'editar', issi? }
  const [form, setForm] = useState(FORM_VACIO);
  const [errorForm, setErrorForm] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = async () => {
    setCargando(true);
    setError(null);
    try {
      const [asig, radios] = await Promise.all([listarAsignacionesRadio(), obtenerRadios().catch(() => [])]);
      setLista(asig.filter((a) => a.sin_radio));
      // Códigos que ya usa una radio: una móvil sin radio con el mismo código sería la misma móvil duplicada
      setCodigosConRadio(new Set((radios || []).filter((r) => r.es_movil).map((r) => clave(r.unicocodigo)).filter(Boolean)));
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  };
  useEffect(() => { cargar(); }, []);

  const abrirNueva = () => { setForm(FORM_VACIO); setErrorForm(null); setModal({ modo: 'nueva' }); };
  const abrirEditar = (m) => {
    setForm({ codigo: m.unit_code, tipo: m.unit_kind, placa: m.plate || '', notas: m.notes || '' });
    setErrorForm(null);
    setModal({ modo: 'editar', issi: m.issi });
  };

  const guardar = async () => {
    const codigo = form.codigo.trim().toUpperCase().replace(/\s+/g, ' ');
    if (!/[A-Z]/.test(codigo) || !/\d/.test(codigo) || codigo.length < 3) {
      setErrorForm('Escribe el nombre y el número de la móvil, por ejemplo ORION 91');
      return;
    }
    const issi = modal.modo === 'editar' ? modal.issi : idMovilSinRadio(codigo);
    const repetida = lista.find((m) => m.issi !== modal.issi && clave(m.unit_code) === clave(codigo));
    if (repetida) { setErrorForm(`Ya existe la móvil sin radio ${repetida.unit_code}`); return; }
    if (codigosConRadio.has(clave(codigo))) { setErrorForm(`${codigo} ya existe con radio TETRA: no hace falta crearla sin radio`); return; }
    setGuardando(true);
    setErrorForm(null);
    try {
      await asignarRadioMovil(issi, { codigo, tipo: form.tipo, placa: form.placa.trim().toUpperCase(), notas: form.notas });
      setAviso(modal.modo === 'editar' ? `Se guardó ${codigo}` : `Se agregó ${codigo}`);
      setModal(null);
      cargar();
    } catch (e) {
      setErrorForm(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async (m) => {
    if (!confirm(`¿Borrar la móvil ${m.unit_code}? Dejará de verse en el mapa y en Despacho. Sus despachos y recorridos anteriores se conservan.`)) return;
    try {
      await quitarAsignacionRadio(m.issi);
      setAviso(`Se borró ${m.unit_code}`);
      cargar();
    } catch (e) {
      setError(e.message);
    }
  };

  const t = clave(busqueda);
  const filtradas = lista.filter((m) => !t || clave(m.unit_code).includes(t) || clave(m.plate).includes(t) || clave(m.notes).includes(t));
  const deApp = lista.filter((m) => origen(m) === 'App').length;
  const enUso = lista.filter((m) => m.en_uso_por).length;

  return (
    <>
      {(error || aviso) && (
        <div className={`municipales-alert ${error ? 'municipales-alert-error' : 'municipales-alert-success'}`} style={{ margin: '0 0 8px' }}>
          {error ? <X size={14} /> : <Check size={14} />}<span>{error || aviso}</span>
          <button className="municipales-alert-close" onClick={() => { setError(null); setAviso(null); }}><X size={12} /></button>
        </div>
      )}
      <div className="municipales-toolbar rgps-toolbar-outer">
        <div className="rgps-stats-inline">
          <span className="rgps-stat-chip total"><span className="rgps-stat-chip-num">{lista.length}</span> móviles sin radio</span>
          <span className="rgps-stat-chip"><span className="rgps-stat-chip-num">{deApp}</span> agregadas desde la app</span>
          <span className="rgps-stat-chip ok"><span className="rgps-dot" style={{ background: '#16a34a' }} /><span className="rgps-stat-chip-num">{enUso}</span> en uso ahora</span>
        </div>
        <div className="rgps-actions-row">
          <SearchInput placeholder="Buscar código, placa o usuario..." value={busqueda} onChange={setBusqueda} />
          <button className="btn-municipales-refresh" onClick={cargar}><RefreshCw size={13} className={cargando ? 'spinning' : ''} /> Actualizar</button>
          <button className="btn-rgps-primary" onClick={abrirNueva}><Plus size={13} /> Agregar móvil sin radio</button>
        </div>
        <small style={{ color: 'var(--theme-text-3)', fontSize: 12 }}>
          Son móviles que no tienen radio TETRA y se ven con el GPS del celular (app de la móvil). Revisa que el código esté bien escrito: es el que se ve en el mapa y en Despacho.
        </small>
      </div>

      <div className="municipales-content rgps-content">
        {cargando && !lista.length ? (
          <div className="municipales-loading-state"><RefreshCw size={28} className="spinning" /><p>Cargando...</p></div>
        ) : !filtradas.length ? (
          <div className="municipales-empty-state">
            <Smartphone size={36} /><h3>Sin móviles sin radio</h3>
            <p>{lista.length ? 'Ninguna coincide con la búsqueda' : 'Cuando un sereno agregue su móvil desde la app aparecerá aquí'}</p>
          </div>
        ) : (
          <div className="municipales-table-wrapper" style={{ flex: 1, overflowY: 'auto', overflowX: 'auto' }}>
            <table className="municipales-table">
              <thead>
                <tr><th>#</th><th>Código</th><th>Tipo</th><th>Placa</th><th>Origen</th><th>En uso ahora</th><th>Última actualización</th><th>Acciones</th></tr>
              </thead>
              <tbody>
                {filtradas.map((m, i) => (
                  <tr key={m.issi}>
                    <td style={{ color: '#94a3b8', fontSize: 12 }}>{i + 1}</td>
                    <td><strong>{m.unit_code}</strong><div style={{ color: '#94a3b8', fontSize: 11 }}>{m.issi}</div></td>
                    <td><span className="municipales-badge municipales-badge-type">{m.unit_kind === 'MOTO' ? 'Moto' : 'Camioneta'}</span></td>
                    <td>{m.plate || '—'}</td>
                    <td title={m.notes || ''}>
                      <span className="municipales-badge" style={origen(m) === 'App' ? { background: '#fef3c7', color: '#b45309' } : { background: '#eef2ff', color: '#4f46e5' }}>
                        {origen(m)}
                      </span>
                    </td>
                    <td>
                      {m.en_uso_por
                        ? <span title={m.ultimo_gps_app ? `Último GPS ${fecha(m.ultimo_gps_app)}` : 'Aún sin GPS'}><span className="rgps-dot" style={{ background: '#16a34a', marginRight: 6 }} />{m.en_uso_por}</span>
                        : '—'}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fecha(m.updated_at)}{m.updated_by ? ` · ${m.updated_by}` : ''}</td>
                    <td>
                      <div className="municipales-action-buttons">
                        <button className="btn-icon-municipales btn-edit" onClick={() => abrirEditar(m)} title="Corregir código, tipo o placa"><Pencil size={13} /></button>
                        <button className="btn-icon-municipales btn-delete" onClick={() => borrar(m)} disabled={!!m.en_uso_por}
                          title={m.en_uso_por ? `La usa ${m.en_uso_por}: que termine su turno antes de borrarla` : 'Borrar'}><Trash2 size={13} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modal && (
        <div className="municipales-modal-overlay">
          <div className="municipales-modal-content" style={{ maxWidth: 440 }}>
            <div className="municipales-modal-header">
              <h2>{modal.modo === 'nueva' ? <><Plus size={18} /><span>Agregar móvil sin radio</span></> : <><Truck size={18} /><span>Corregir móvil</span></>}</h2>
              <button className="btn-icon-municipales" onClick={() => setModal(null)}><X size={16} /></button>
            </div>
            <div className="municipales-modal-body">
              {errorForm && <div className="municipales-alert municipales-alert-error"><X size={13} /><span>{errorForm}</span></div>}
              <div className="municipales-form-group">
                <label><span>Código de la móvil *</span></label>
                <input autoFocus value={form.codigo} placeholder="Ej: ORION 91" onChange={(e) => setForm((p) => ({ ...p, codigo: e.target.value.toUpperCase() }))} />
                <small style={{ color: 'var(--theme-text-3)', fontSize: 12, marginTop: 4 }}>Nombre y número, tal como está rotulada la móvil.</small>
              </div>
              <div className="municipales-form-group">
                <label><span>Tipo</span></label>
                <select value={form.tipo} onChange={(e) => setForm((p) => ({ ...p, tipo: e.target.value }))}>
                  <option value="CAMIONETA">Camioneta</option>
                  <option value="MOTO">Moto</option>
                </select>
              </div>
              <div className="municipales-form-group">
                <label><span>Placa</span></label>
                <input value={form.placa} placeholder="Opcional" onChange={(e) => setForm((p) => ({ ...p, placa: e.target.value.toUpperCase() }))} />
              </div>
              <div className="municipales-form-group">
                <label><span>Notas</span></label>
                <input value={form.notas} placeholder="Opcional" maxLength={500} onChange={(e) => setForm((p) => ({ ...p, notas: e.target.value }))} />
              </div>
            </div>
            <div className="municipales-modal-footer" style={{ paddingTop: 8, paddingBottom: 12, justifyContent: 'flex-end', paddingRight: 10 }}>
              <button className="btn-cancel" onClick={() => setModal(null)}>Cancelar</button>
              <button className="btn-save" onClick={guardar} disabled={guardando}>
                {guardando ? <><RefreshCw size={13} className="spinning" /> Guardando...</> : <><Save size={13} /> Guardar</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default MovilesSinRadio;
