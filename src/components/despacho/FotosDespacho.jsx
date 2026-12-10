import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PiCamera, PiCaretLeft, PiCaretRight, PiX } from 'react-icons/pi';
import { obtenerFotosDespacho, obtenerImagenFoto } from '../../services/patrullajeService';
import { fmtHora } from './util';

/**
 * Fotos que la unidad tomó desde la app de la móvil. Se cargan solo al abrirlas (la imagen se pide con sesión
 * y se muestra desde memoria). Clic en una foto: se ve en grande, con flechas para pasar a la siguiente.
 */
const FotosDespacho = ({ id, cantidad, titulo }) => {
  const [abierto, setAbierto] = useState(false);
  const [fotos, setFotos] = useState(null); // [{ ...datos, url }]
  const [error, setError] = useState(null);
  const [visor, setVisor] = useState(null); // índice de la foto en grande

  // Al abrir (o si llegan fotos nuevas) se piden la lista y las imágenes
  useEffect(() => {
    if (!abierto) return undefined;
    let vivo = true;
    const urls = [];
    (async () => {
      try {
        setError(null);
        const lista = await obtenerFotosDespacho(id);
        const conImagen = await Promise.all(
          lista.map(async (f) => {
            try {
              const url = URL.createObjectURL(await obtenerImagenFoto(f.id));
              urls.push(url);
              return { ...f, url };
            } catch {
              return { ...f, url: null };
            }
          }),
        );
        if (vivo) setFotos(conImagen);
      } catch (e) {
        if (vivo) setError(e.message);
      }
    })();
    return () => {
      vivo = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [abierto, id, cantidad]);

  useEffect(() => {
    if (visor === null) return undefined;
    const teclas = (e) => {
      if (e.key === 'Escape') setVisor(null);
      if (e.key === 'ArrowRight') setVisor((i) => Math.min((fotos?.length ?? 1) - 1, i + 1));
      if (e.key === 'ArrowLeft') setVisor((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', teclas);
    return () => window.removeEventListener('keydown', teclas);
  }, [visor, fotos]);

  const actual = visor !== null ? fotos?.[visor] : null;

  return (
    <>
      <button className="cdp-btn mini cdp-fotos-btn" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
        <PiCamera size={13} /> {cantidad} {cantidad === 1 ? 'foto' : 'fotos'} de la unidad
      </button>
      {abierto && (
        error ? <div className="cdp-fotos-msg">{error}</div>
          : !fotos ? <div className="cdp-fotos-msg">Cargando fotos…</div>
            : (
              <div className="cdp-fotos">
                {fotos.map((f, i) => (
                  <button key={f.id} onClick={() => f.url && setVisor(i)} title={`${f.subida_por}, ${fmtHora(f.tomada_en || f.subida_en)}`}>
                    {f.url ? <img src={f.url} alt={`Foto ${i + 1} del despacho`} loading="lazy" /> : <span className="cdp-fotos-msg">No disponible</span>}
                  </button>
                ))}
              </div>
            )
      )}
      {actual && createPortal(
        <div className="cdp-foto-visor" role="dialog" aria-label="Foto del despacho" onClick={() => setVisor(null)}>
          <img src={actual.url} alt={`Foto ${visor + 1} de ${fotos.length}`} onClick={(e) => e.stopPropagation()} />
          <div className="cdp-foto-visor-pie" onClick={(e) => e.stopPropagation()}>
            <button className="cdp-btn mini" disabled={visor === 0} onClick={() => setVisor(visor - 1)} aria-label="Anterior"><PiCaretLeft size={14} /></button>
            <span>
              {titulo} · Foto {visor + 1} de {fotos.length} · {actual.subida_por}, {fmtHora(actual.tomada_en || actual.subida_en)}
            </span>
            {actual.lat !== null && actual.lng !== null && (
              <a href={`https://www.google.com/maps?q=${actual.lat},${actual.lng}`} target="_blank" rel="noreferrer">Dónde se tomó</a>
            )}
            <a href={actual.url} download={`despacho-${id}-foto-${visor + 1}.jpg`}>Descargar</a>
            <button className="cdp-btn mini" disabled={visor === fotos.length - 1} onClick={() => setVisor(visor + 1)} aria-label="Siguiente"><PiCaretRight size={14} /></button>
            <button className="cdp-btn mini" onClick={() => setVisor(null)} aria-label="Cerrar"><PiX size={14} /></button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};

export default FotosDespacho;
