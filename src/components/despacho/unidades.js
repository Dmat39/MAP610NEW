// Reglas y constantes de la vista de operador (fase 3). Los componentes están en Operador.jsx.
import { PiPauseCircle, PiArrowSquareOut, PiWifiSlash, PiMapTrifold, PiWarningOctagon, PiPath, PiHandPalm, PiMegaphone, PiProhibit, PiTimer, PiSecurityCamera } from 'react-icons/pi';
import { ESTADOS, MINUTOS_GPS_VIEJO, estadoRecurso } from '../mapa/estados';

export const nombreEstado = (key) => ESTADOS.find((e) => e.key === key)?.label ?? key;

/** Estado de una unidad para listas y tarjeta (incluye "sin GPS reciente" cuando está libre pero su posición es vieja). */
export const estadoUnidad = (u, despacho) => {
  const e = estadoRecurso(u, despacho);
  return e === 'disponible' && (u.minutos_sin_reporte ?? 0) > MINUTOS_GPS_VIEJO ? 'gps_viejo' : e;
};

/** Clave única de una unidad: 'MOVIL:issi', 'RADIO:issi' o 'BODYCAM:codigo'. */
export const claveUnidad = (u) => `${u.tipo}:${u.id}`;

export const nombreTipoUnidad = (u) =>
  (u.tipo === 'MOVIL' ? ({ MOTO: 'Moto', CAMION: 'Camioneta' }[u.subtipo] ?? 'Camioneta') : u.tipo === 'BODYCAM' ? 'Bodycam' : 'Sereno con radio');

export const TIPO_ALERTA = {
  DETENIDA: { label: 'Detenida', icon: PiPauseCircle, desc: 'Más de 15 min quieta fuera de una parada' },
  FUERA_JURISDICCION: { label: 'Fuera de jurisdicción', icon: PiArrowSquareOut, desc: 'Lejos de la jurisdicción de su ruta' },
  SIN_REPORTE: { label: 'Dejó de reportar', icon: PiWifiSlash, desc: 'Estaba en línea y dejó de reportar' },
  JURISDICCION_SIN_MOVIL: { label: 'Jurisdicción sin móvil', icon: PiMapTrifold, desc: 'Ninguna móvil con GPS en servicio' },
  NOVEDAD_PARADA: { label: 'Novedad en parada', icon: PiWarningOctagon, desc: 'El sereno reportó una novedad en una parada de su ruta' },
  DESVIADO: { label: 'Desviada de su ruta', icon: PiPath, desc: 'Lejos de su ruta inteligente sin tener despacho' },
  APOYO: { label: 'Pide apoyo', icon: PiHandPalm, desc: 'La unidad pidió apoyo desde la app', urgente: true },
  REPORTE_MOVIL: { label: 'Reporte de la móvil', icon: PiMegaphone, desc: 'Hecho que encontró patrullando: despáchalo si hace falta' },
  RECHAZO_DESPACHO: { label: 'No puede atender', icon: PiProhibit, desc: 'Rechazó el despacho: reasigna la emergencia', urgente: true },
  SIN_RESPUESTA: { label: 'Sin respuesta', icon: PiTimer, desc: 'No aceptó el despacho en 15 s' },
  ALERTA_CAMARA: { label: 'Alerta de cámara', icon: PiSecurityCamera, desc: 'Hecho visto en cámara (MIT): punto caliente para las rutas' },
};
// Alertas que suenan y avisan al llegar (las genera una persona o un despacho)
export const ALERTAS_CON_SONIDO = ['NOVEDAD_PARADA', 'APOYO', 'REPORTE_MOVIL', 'RECHAZO_DESPACHO', 'SIN_RESPUESTA'];
export const MOTIVO_RECHAZO = {
  OTRA_EMERGENCIA: 'Atiende otra emergencia', AVERIA: 'Vehículo averiado', COMBUSTIBLE: 'Sin combustible',
  LEJOS: 'Está muy lejos', SIN_PERSONAL: 'Falta personal', OTRO: 'Otro motivo',
};

/** Estado de una parada de ruta para la central: hecha (con su reporte), en la parada ahora, o pendiente. */
export const estadoParada = (s) => {
  if (s.report_status === 'NOVEDAD') return { clase: 'novedad', texto: `Novedad: ${TIPO_NOVEDAD[s.report_type] ?? s.report_type ?? 'otra'}${s.report_note ? ` (${s.report_note})` : ''}` };
  if (s.report_status === 'DESPEJADO') return { clase: 'visitada', texto: 'Área despejada' };
  if (s.visited_at) return { clase: 'visitada', texto: 'Visitada' };
  if (s.arrived_at) return { clase: 'en-parada', texto: 'En la parada ahora' };
  return null;
};

export const TIPO_NOVEDAD = {
  SOSPECHOSOS: 'Personas sospechosas',
  ALCOHOL_DROGAS: 'Consumo de alcohol o drogas',
  VEHICULO: 'Vehículo sospechoso o abandonado',
  RINA: 'Riña o desorden',
  DELITO: 'Delito en curso',
  ALUMBRADO: 'Zona oscura o sin alumbrado',
  OTRO: 'Otro',
};

export const ATAJOS = [
  ['N', 'Nueva emergencia: marcar el punto en el mapa'],
  ['E', 'Enviar la móvil sugerida (la primera de la lista)'],
  ['↓ / ↑', 'Siguiente / anterior incidencia pendiente'],
  ['L', 'Marcar la llegada del despacho en camino más antiguo'],
  ['C', 'Cerrar el despacho activo más antiguo (pide el resultado)'],
  ['/', 'Ir al buscador'],
  ['1 a 5', 'Cambiar de vista: mapa en vivo, ficha, rutas, incidencias, reportes'],
  ['Esc', 'Cerrar tarjeta, emergencia o modo de marcado'],
  ['?', 'Mostrar u ocultar esta ayuda'],
];
