// Mapa de calor de cobertura (fase 4): dónde patrullaron de verdad las móviles en el turno.
import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet.heat/dist/leaflet-heat.js';

/** `puntos`: [[lat, lng], ...]. Se dibuja con leaflet.heat (ya usado en el mapa general). */
const GRADIENTE_AZUL = { 0.2: '#bfdbfe', 0.5: '#3b82f6', 0.8: '#1d4ed8', 1: '#1e3a8a' };
// Delitos (incidencias delictivas): amarillo -> naranja -> rojo (como el mapa de calor de la presentación)
export const GRADIENTE_INCIDENCIAS = { 0.2: '#fde68a', 0.5: '#fb923c', 0.8: '#ea580c', 1: '#b91c1c' };

const CapaCalor = ({ puntos, gradiente = GRADIENTE_AZUL, radio = 14 }) => {
  const map = useMap();
  const capa = useRef(null);
  useEffect(() => {
    if (capa.current) { map.removeLayer(capa.current); capa.current = null; }
    if (!puntos?.length || !L.heatLayer) return undefined;
    // Con muchos puntos (un mes, un año) cada uno pesa menos: si no, todo el mapa se pone rojo y no se distinguen las zonas
    const intensidad = Math.max(0.12, Math.min(0.6, 0.6 * Math.sqrt(60 / puntos.length)));
    capa.current = L.heatLayer(puntos.map(([lat, lng]) => [lat, lng, intensidad]), {
      radius: radio, blur: Math.round(radio * 0.9), maxZoom: 16, minOpacity: 0.3,
      gradient: gradiente,
    }).addTo(map);
    return () => { if (capa.current) { map.removeLayer(capa.current); capa.current = null; } };
  }, [map, puntos, gradiente, radio]);
  return null;
};

export default CapaCalor;
