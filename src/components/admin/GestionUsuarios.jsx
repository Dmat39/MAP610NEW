import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus, Edit2, Trash2, X, Save, RefreshCw, User, Mail, Phone, Shield, Eye, EyeOff, Smartphone, Monitor, RotateCcw, Clock, MapPin, LogOut, Globe2, LockKeyhole } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import usuariosService from '../../services/usuariosService';
import rolesService from '../../services/rolesService';
import UseUrlParamsManager from '../../hooks/UseUrlParamsManager';
import SearchInput from '../Table/SearchInput';
import TablePagination from '../Table/TablePagination';
import './GestionUsuarios.css';

const EMPTY_FORM = {
  name: '',
  lastname: '',
  username: '',
  email: '',
  dni: '',
  phone: '',
  password: '',
  custom_role_id: '',
  max_sessions: '',
  mobile_only: false,
  network_access: 'PUBLIC',
  schedule_enabled: false,
  access_start: '07:00',
  access_end: '14:00',
  access_days: [1, 2, 3, 4, 5, 6],
  show_location_pin: false,
};

// Horario de acceso: 1 = lunes … 7 = domingo (hora de Lima)
const WEEK_DAYS = [
  { n: 1, short: 'L', name: 'lun' }, { n: 2, short: 'M', name: 'mar' }, { n: 3, short: 'X', name: 'mié' },
  { n: 4, short: 'J', name: 'jue' }, { n: 5, short: 'V', name: 'vie' }, { n: 6, short: 'S', name: 'sáb' },
  { n: 7, short: 'D', name: 'dom' },
];

const describeDays = (days = []) => {
  const sorted = [...days].sort((a, b) => a - b);
  if (!sorted.length || sorted.length === 7) return 'todos los días';
  const contiguous = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  const name = (d) => WEEK_DAYS[d - 1].name;
  return contiguous && sorted.length > 2
    ? `${name(sorted[0])} a ${name(sorted[sorted.length - 1])}`
    : sorted.map(name).join(', ');
};

const sameDays = (a = [], b = []) => [...a].sort().join(',') === [...b].sort().join(',');

// Resumen legible del user-agent de una sesión: "Chrome · Windows"
const describeUserAgent = (ua) => {
  if (!ua) return 'Dispositivo desconocido';
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : 'Navegador';
  const os = /Android/.test(ua) ? 'Android'
    : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Windows/.test(ua) ? 'Windows'
    : /Mac OS/.test(ua) ? 'macOS'
    : /Linux/.test(ua) ? 'Linux'
    : '';
  return os ? `${browser} · ${os}` : browser;
};

// device_bound_at se guarda con la hora de Lima como si fuera UTC (timezoneHelper del backend)
const formatBoundAt = (iso) => {
  if (!iso) return '';
  return new Date(iso).toLocaleString('es-PE', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  });
};

const GestionUsuarios = () => {
  const location = useLocation();
  const { addParams, getParams, removeParams } = UseUrlParamsManager();
  const params = getParams();

  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [count, setCount] = useState(0);
  const [update, setUpdate] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState('create');
  const [selectedUser, setSelectedUser] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [originalData, setOriginalData] = useState(null);

  const [formData, setFormData] = useState(EMPTY_FORM);
  const [customRoles, setCustomRoles] = useState([]);

  // Modal de sesiones abiertas
  const [sessionsUser, setSessionsUser] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState(null);

  const { isSuperAdmin, hasModuleAccess } = useAuth();
  const isAdmin = isSuperAdmin || hasModuleAccess('usuarios');

  // Cargar roles personalizados una sola vez
  useEffect(() => {
    if (isAdmin) {
      rolesService.getAll({ limit: 100 })
        .then(res => setCustomRoles(res.data || []))
        .catch(() => setCustomRoles([]));
    }
  }, []);

  useEffect(() => {
    if (isAdmin) loadUsuarios();
  }, [location.search, update]);

  const loadUsuarios = async () => {
    try {
      setLoading(true);
      setError(null);
      const filters = {
        search: params.search || '',
        custom_role_id: params.custom_role_id || '',
        page:  parseInt(params.page)  || 1,
        limit: parseInt(params.limit) || 20,
      };
      const response = await usuariosService.getAll(filters);
      setUsuarios(Array.isArray(response.data) ? response.data : []);
      setCount(response.count || response.data?.length || 0);
    } catch (err) {
      setError(err.message);
      setUsuarios([]);
      setCount(0);
    } finally {
      setLoading(false);
    }
  };

  const refreshData = () => setUpdate(prev => !prev);

  const openCreateModal = () => {
    setModalMode('create');
    setFormData(EMPTY_FORM);
    setSelectedUser(null);
    setShowModal(true);
    setShowPassword(false);
  };

  const openEditModal = async (usuario) => {
    try {
      setLoading(true);
      setError(null);
      setModalMode('edit');
      setSelectedUser(usuario);
      const response = await usuariosService.getById(usuario.id);
      const fullData = response.data || response;
      const editData = {
        name:           fullData.name || '',
        lastname:       fullData.lastname || '',
        username:       fullData.username || '',
        email:          fullData.email || '',
        dni:            fullData.dni || '',
        phone:          fullData.phone || '',
        password:       '',
        custom_role_id: fullData.custom_role_id || '',
        max_sessions:   String(fullData.max_sessions ?? ''),
        mobile_only:    !!fullData.mobile_only,
        network_access: fullData.network_access || 'PUBLIC',
        schedule_enabled: !!(fullData.access_start && fullData.access_end),
        access_start:   fullData.access_start || EMPTY_FORM.access_start,
        access_end:     fullData.access_end || EMPTY_FORM.access_end,
        access_days:    fullData.access_days?.length ? [...fullData.access_days] : [...EMPTY_FORM.access_days],
        show_location_pin: !!fullData.show_location_pin,
      };
      setSelectedUser({ ...usuario, ...fullData });
      setFormData(editData);
      setOriginalData({ ...editData });
      setShowModal(true);
      setShowPassword(false);
    } catch (err) {
      setError(err.message || 'Error al cargar datos del usuario');
    } finally {
      setLoading(false);
    }
  };

  const closeModal = () => {
    setShowModal(false);
    setSelectedUser(null);
    setOriginalData(null);
    setFormData(EMPTY_FORM);
    setShowPassword(false);
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const toggleDay = (n) => {
    setFormData(prev => ({
      ...prev,
      access_days: prev.access_days.includes(n)
        ? prev.access_days.filter(d => d !== n)
        : [...prev.access_days, n].sort((a, b) => a - b),
    }));
  };

  // Campos de horario a enviar al backend (null = sin restricción)
  const schedulePayload = () => formData.schedule_enabled
    ? { access_start: formData.access_start, access_end: formData.access_end, access_days: formData.access_days }
    : { access_start: null, access_end: null, access_days: [] };

  const validateForm = () => {
    if (!formData.name.trim())     return 'El nombre es obligatorio';
    if (!formData.lastname.trim()) return 'El apellido es obligatorio';
    if (!formData.username.trim()) return 'El usuario es obligatorio';
    if (!formData.email.trim())    return 'El email es obligatorio';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) return 'El email no tiene un formato válido';
    if (!formData.dni.trim())      return 'El DNI es obligatorio';
    if (!/^\d{8}$/.test(formData.dni))   return 'El DNI debe tener exactamente 8 dígitos numéricos';
    if (!formData.phone.trim())    return 'El teléfono es obligatorio';
    if (!/^\d{9}$/.test(formData.phone)) return 'El teléfono debe tener exactamente 9 dígitos numéricos';
    if (!formData.custom_role_id)  return 'Debes seleccionar un rol';
    if (modalMode === 'create' && !formData.password.trim()) return 'La contraseña es obligatoria';
    if (formData.schedule_enabled) {
      if (!formData.access_start || !formData.access_end) return 'Indica la hora de inicio y de fin del horario';
      if (formData.access_start === formData.access_end) return 'La hora de inicio y la de fin no pueden ser iguales';
      if (!formData.access_days.length) return 'Marca al menos un día del horario';
    }
    // "Solo app móvil" fija 1 sesión en el backend: no se valida el límite
    if (formData.mobile_only) return null;
    if (formData.max_sessions !== '' && !/^\d+$/.test(formData.max_sessions)) return 'El límite de sesiones debe ser un número entero';
    if (formData.max_sessions !== '' && (Number(formData.max_sessions) < 1 || Number(formData.max_sessions) > 500)) return 'El límite de sesiones debe estar entre 1 y 500';
    if (modalMode === 'edit' && formData.max_sessions === '') return 'El límite de sesiones es obligatorio';
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) { setError(validationError); return; }

    try {
      setLoading(true);
      setError(null);

      if (modalMode === 'create') {
        const { max_sessions, mobile_only, schedule_enabled, access_start, access_end, access_days, ...rest } = formData;
        // Vacío = el backend asigna el valor por defecto según el rol (50 operador, 1 el resto).
        // Solo app móvil = el backend fija 1 sesión.
        const base = mobile_only
          ? { ...rest, mobile_only: true }
          : max_sessions === '' ? rest : { ...rest, max_sessions: Number(max_sessions) };
        const payload = schedule_enabled ? { ...base, ...schedulePayload() } : base;
        await usuariosService.create(payload);
        setSuccess('Usuario creado exitosamente');
      } else {
        const changedFields = {};
        const fields = ['name','lastname','email','dni','phone','custom_role_id'];
        for (const f of fields) {
          if (formData[f] !== originalData[f]) changedFields[f] = formData[f];
        }
        if (formData.password?.trim()) changedFields.password = formData.password;
        if (formData.mobile_only !== originalData.mobile_only) changedFields.mobile_only = formData.mobile_only;
        if (formData.network_access !== originalData.network_access) changedFields.network_access = formData.network_access;
        if (formData.show_location_pin !== originalData.show_location_pin) changedFields.show_location_pin = formData.show_location_pin;
        if (!formData.mobile_only && formData.max_sessions !== originalData.max_sessions) changedFields.max_sessions = Number(formData.max_sessions);
        const scheduleChanged = formData.schedule_enabled !== originalData.schedule_enabled || (formData.schedule_enabled && (
          formData.access_start !== originalData.access_start ||
          formData.access_end !== originalData.access_end ||
          !sameDays(formData.access_days, originalData.access_days)));
        if (scheduleChanged) Object.assign(changedFields, schedulePayload());

        if (Object.keys(changedFields).length === 0) {
          setError('No se han realizado cambios');
          setLoading(false);
          return;
        }
        await usuariosService.update(selectedUser.id, changedFields);
        setSuccess('Usuario actualizado exitosamente');
      }

      closeModal();
      refreshData();
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err.message || 'Error al guardar el usuario');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (usuario) => {
    if (!window.confirm(`¿Estás seguro de eliminar al usuario "${usuario.username}"?`)) return;
    try {
      setLoading(true);
      setError(null);
      await usuariosService.delete(usuario.id);
      setSuccess('Usuario eliminado exitosamente');
      refreshData();
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err.message || 'Error al eliminar el usuario');
    } finally {
      setLoading(false);
    }
  };

  const handleResetDevice = async (usuario) => {
    const equipo = usuario.device_info ? ` (${usuario.device_info})` : '';
    if (!window.confirm(
      `¿Restablecer el dispositivo vinculado de "${usuario.username}"${equipo}?\n\n` +
      'Se cerrará su sesión en la app y el próximo ingreso desde la app vinculará el celular nuevo.\n' +
      'Si no cambió de celular, cambia también su contraseña.'
    )) return;
    try {
      setLoading(true);
      setError(null);
      const response = await usuariosService.resetDevice(usuario.id);
      const updated = response.data || response;
      if (showModal) setSelectedUser(prev => ({ ...prev, ...updated }));
      setSuccess(`Dispositivo de "${usuario.username}" restablecido`);
      refreshData();
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err.message || 'Error al restablecer el dispositivo');
    } finally {
      setLoading(false);
    }
  };

  const loadSessions = async (usuario) => {
    try {
      setSessionsLoading(true);
      setSessionsError(null);
      setSessions(await usuariosService.getSessions(usuario.id));
    } catch (err) {
      setSessionsError(err.message);
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  };

  const openSessionsModal = (usuario) => {
    setSessionsUser(usuario);
    setSessions([]);
    loadSessions(usuario);
  };

  const closeSessionsModal = () => {
    setSessionsUser(null);
    setSessions([]);
    setSessionsError(null);
    refreshData();
  };

  // sesion = null cierra todas las sesiones del usuario
  const handleCloseSession = async (sesion) => {
    const aviso = sesion?.current
      ? 'Es tu sesión actual: saldrás del sistema.'
      : 'El usuario volverá a la pantalla de ingreso.';
    const pregunta = sesion
      ? `¿Cerrar la sesión de "${sessionsUser.username}" en ${sesion.is_mobile ? 'la app móvil' : describeUserAgent(sesion.user_agent)}?`
      : `¿Cerrar todas las sesiones de "${sessionsUser.username}"?`;
    if (!window.confirm(`${pregunta}\n\n${aviso}`)) return;
    try {
      setSessionsLoading(true);
      setSessionsError(null);
      await usuariosService.closeSessions(sessionsUser.id, sesion?.id);
      await loadSessions(sessionsUser);
    } catch (err) {
      setSessionsError(err.message);
      setSessionsLoading(false);
    }
  };

  const handleSearch = (searchTerm) => {
    if (searchTerm) addParams({ search: searchTerm, page: '1' });
    else { removeParams(['search']); addParams({ page: '1' }); }
  };

  const handleRoleFilter = (custom_role_id) => {
    if (custom_role_id) addParams({ custom_role_id, page: '1' });
    else { removeParams(['custom_role_id']); addParams({ page: '1' }); }
  };

  // Helpers de display: usa el nombre del rol custom si está disponible
  const getRoleName = (usuario) =>
    usuario.custom_role?.name || usuario.rol || '—';

  const getRoleColor = (usuario) => {
    const slug = usuario.custom_role?.system_slug || usuario.rol;
    const map = {
      SUPERADMIN:    '#dc2626',
      ADMINISTRATOR: '#ef4444',
      SUPERVISOR:    '#f59e0b',
      CODISEC:       '#8b5cf6',
      OPERATOR:      '#3b82f6',
      VIEWER:        '#10b981',
      PNP:           '#0ea5e9',
    };
    return map[slug] || '#6b7280';
  };

  if (!isAdmin) {
    return (
      <div className="gestion-container">
        <div className="access-denied">
          <Shield size={48} />
          <h2>Acceso Denegado</h2>
          <p>No tienes permisos para acceder a esta sección</p>
        </div>
      </div>
    );
  }

  return (
    <div className="gestion-container">
      <div className="gestion-header">
        <div className="gestion-header-content">
          <div className="gestion-header-icon"><User size={24} /></div>
          <div className="gestion-header-text">
            <h1>Gestión de Usuarios</h1>
            <p>Administra los usuarios del sistema</p>
          </div>
        </div>
        <div className="gestion-header-actions">
          <button onClick={refreshData} className="btn-secondary">
            <RefreshCw size={15} className={loading ? 'spinning' : ''} /> Actualizar
          </button>
          <button onClick={openCreateModal} className="btn-primary">
            <Plus size={18} />
            <span>Nuevo Usuario</span>
          </button>
        </div>
      </div>

      {error && !showModal && (
        <div className="alert alert-error">
          <X size={18} />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="alert-close"><X size={16} /></button>
        </div>
      )}

      {success && (
        <div className="alert alert-success">
          <Save size={18} />
          <span>{success}</span>
          <button onClick={() => setSuccess(null)} className="alert-close"><X size={16} /></button>
        </div>
      )}

      <div className="gestion-filters">
        <SearchInput
          placeholder="Buscar por nombre, usuario o email..."
          onSearch={handleSearch}
          defaultValue={params.search || ''}
        />
        <select
          className="filter-select"
          value={params.custom_role_id || ''}
          onChange={(e) => handleRoleFilter(e.target.value)}
        >
          <option value="">Todos los roles</option>
          {customRoles.map(cr => (
            <option key={cr.id} value={cr.id}>{cr.name}</option>
          ))}
        </select>
      </div>

      <div className="gestion-content">
        {loading ? (
          <div className="loading-state">
            <RefreshCw size={32} className="spinning" />
            <p>Cargando usuarios...</p>
          </div>
        ) : usuarios.length === 0 ? (
          <div className="empty-state">
            <User size={48} />
            <h3>No hay usuarios registrados</h3>
            <p>Comienza creando un nuevo usuario</p>
            <button onClick={openCreateModal} className="btn-primary">
              <Plus size={18} /><span>Crear Usuario</span>
            </button>
          </div>
        ) : (
          <>
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Usuario</th>
                    <th>Email</th>
                    <th>Rol</th>
                    <th>Sesiones</th>
                    <th>Acceso</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {usuarios.map((usuario) => (
                    <tr key={usuario.id}>
                      <td>
                        <div className="user-cell">
                          <div
                            className="user-avatar-small"
                            style={{ background: getRoleColor(usuario) }}
                          >
                            {usuario.username?.substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <span className="username">{usuario.username}</span>
                            <div style={{ fontSize: '11px', color: '#6b7280' }}>
                              {usuario.name} {usuario.lastname}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="email-cell">
                          <Mail size={14} />
                          <span>{usuario.email}</span>
                        </div>
                      </td>
                      <td>
                        <span
                          className="role-badge"
                          style={{
                            background: `${getRoleColor(usuario)}15`,
                            color: getRoleColor(usuario),
                            border: `1px solid ${getRoleColor(usuario)}40`,
                          }}
                        >
                          {getRoleName(usuario)}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`sessions-badge ${usuario.active_sessions > 0 ? 'sessions-active' : ''}`}
                          onClick={() => openSessionsModal(usuario)}
                          title="Ver y cerrar sesiones abiertas"
                        >
                          <span className="sessions-dot" />
                          {usuario.active_sessions > 0
                            ? `${usuario.active_sessions} activa${usuario.active_sessions === 1 ? '' : 's'}`
                            : 'Sin sesión'}
                          <span className="sessions-max">/ {usuario.max_sessions ?? '-'}</span>
                        </button>
                      </td>
                      <td>
                        <span className={`access-badge ${usuario.network_access === 'INTERNAL' ? 'access-schedule' : 'access-web'}`}>
                          {usuario.network_access === 'INTERNAL' ? <LockKeyhole size={12} /> : <Globe2 size={12} />}
                          {usuario.network_access === 'INTERNAL' ? 'Solo sede' : 'Público'}
                        </span>
                        {usuario.mobile_only ? (
                          <span
                            className={`access-badge ${usuario.device_bound_at ? 'access-bound' : 'access-pending'}`}
                            title={usuario.device_bound_at
                              ? `Vinculado: ${usuario.device_info || 'equipo sin nombre'} · ${formatBoundAt(usuario.device_bound_at)}`
                              : 'Se vinculará en su primer ingreso desde la app'}
                          >
                            <Smartphone size={12} />
                            {usuario.device_bound_at ? 'App · vinculado' : 'App · sin vincular'}
                          </span>
                        ) : (
                          <span className="access-badge access-web"><Monitor size={12} /> Web</span>
                        )}
                        {usuario.show_location_pin && (
                          <span className="access-badge access-location" title="Ve el pin de su ubicación en el mapa">
                            <MapPin size={12} /> Ubicación
                          </span>
                        )}
                        {usuario.access_start && usuario.access_end && (
                          <span className="access-badge access-schedule" title={`Horario de acceso: de ${usuario.access_start} a ${usuario.access_end}, ${describeDays(usuario.access_days)}`}>
                            <Clock size={12} /> {usuario.access_start}–{usuario.access_end}
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="action-buttons">
                          {usuario.mobile_only && usuario.device_bound_at && (
                            <button onClick={() => handleResetDevice(usuario)} className="btn-icon btn-reset-device" title="Restablecer dispositivo vinculado">
                              <RotateCcw size={16} />
                            </button>
                          )}
                          <button onClick={() => openEditModal(usuario)} className="btn-icon btn-edit" title="Editar">
                            <Edit2 size={16} />
                          </button>
                          <button onClick={() => handleDelete(usuario)} className="btn-icon btn-delete" title="Eliminar">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <TablePagination
              currentPage={parseInt(params.page) || 1}
              totalItems={count}
              itemsPerPage={parseInt(params.limit) || 20}
              onPageChange={(page) => addParams({ page: page.toString() })}
              onLimitChange={(limit) => addParams({ limit: limit.toString(), page: '1' })}
            />
          </>
        )}
      </div>

      {showModal && (
        <div className="modal-overlay">
          <div className="modal-content">

            {/* Header */}
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon">
                  {modalMode === 'create' ? <Plus size={20} /> : <Edit2 size={20} />}
                </div>
                <div className="modal-header-text">
                  <h2>{modalMode === 'create' ? 'Nuevo Usuario' : 'Editar Usuario'}</h2>
                  <p>{modalMode === 'create' ? 'Completa los datos para registrar al usuario' : `Modificando: ${selectedUser?.username}`}</p>
                </div>
              </div>
              <button onClick={closeModal} className="btn-icon"><X size={18} /></button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="modal-body">

                {error && (
                  <div className="alert alert-error" style={{ marginBottom: 18 }}>
                    <X size={16} />
                    <span>{error}</span>
                    <button onClick={() => setError(null)} className="alert-close"><X size={14} /></button>
                  </div>
                )}

                {/* ── Sección: Datos Personales ───────── */}
                <div className="user-form-section">
                  <div className="user-form-section-header">
                    <User size={13} /> Datos Personales
                  </div>
                  <div className="user-form-grid">
                    <div className="form-group">
                      <label htmlFor="name"><User size={12} /> Nombre *</label>
                      <input type="text" id="name" name="name" value={formData.name}
                        onChange={handleInputChange} placeholder="Ej: Juan" required />
                    </div>
                    <div className="form-group">
                      <label htmlFor="lastname"><User size={12} /> Apellido *</label>
                      <input type="text" id="lastname" name="lastname" value={formData.lastname}
                        onChange={handleInputChange} placeholder="Ej: Pérez" required />
                    </div>
                    <div className="form-group">
                      <label htmlFor="dni"><Shield size={12} /> DNI *</label>
                      <input type="text" id="dni" name="dni" value={formData.dni}
                        onChange={handleInputChange} placeholder="12345678" required maxLength="8" />
                    </div>
                    <div className="form-group">
                      <label htmlFor="phone"><Phone size={12} /> Teléfono *</label>
                      <input type="tel" id="phone" name="phone" value={formData.phone}
                        onChange={handleInputChange} placeholder="999999999" required maxLength="9" />
                    </div>
                  </div>
                </div>

                {/* ── Sección: Acceso al Sistema ──────── */}
                <div className="user-form-section" style={{ marginBottom: 0 }}>
                  <div className="user-form-section-header">
                    <Shield size={13} /> Acceso al Sistema
                  </div>
                  <div className="user-form-grid">
                    <div className="form-group">
                      <label htmlFor="username"><User size={12} /> Usuario *</label>
                      <input type="text" id="username" name="username" value={formData.username}
                        onChange={handleInputChange} placeholder="jperez" required
                        disabled={modalMode === 'edit'} />
                      {modalMode === 'edit' && (
                        <span className="form-hint">El usuario no se puede modificar</span>
                      )}
                    </div>
                    <div className="form-group">
                      <label htmlFor="email"><Mail size={12} /> Correo Electrónico *</label>
                      <input type="email" id="email" name="email" value={formData.email}
                        onChange={handleInputChange} placeholder="usuario@ejemplo.com" required />
                    </div>
                    <div className="form-group">
                      <label htmlFor="password">
                        <Eye size={12} />
                        Contraseña {modalMode === 'edit' && <span style={{ fontWeight: 400, textTransform: 'none', fontSize: 11, color: '#94a3b8' }}>(opcional)</span>}
                      </label>
                      <div className="password-input-wrapper">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          id="password" name="password" value={formData.password}
                          onChange={handleInputChange}
                          placeholder={modalMode === 'create' ? 'Ingresa la contraseña' : 'Sin cambios si se deja vacío'}
                          required={modalMode === 'create'}
                        />
                        <button type="button" onClick={() => setShowPassword(!showPassword)} className="password-toggle">
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                    <div className="form-group">
                      <label htmlFor="custom_role_id"><Shield size={12} /> Rol *</label>
                      <select id="custom_role_id" name="custom_role_id"
                        value={formData.custom_role_id} onChange={handleInputChange} required>
                        <option value="">Seleccionar rol...</option>
                        {customRoles.map(cr => (
                          <option key={cr.id} value={cr.id}>{cr.name}</option>
                        ))}
                      </select>
                      {customRoles.length === 0 && (
                        <span className="form-hint" style={{ color: '#ef4444' }}>
                          No hay roles. Crea uno en la sección Roles.
                        </span>
                      )}
                    </div>
                    <div className="form-group">
                      <label htmlFor="network_access"><LockKeyhole size={12} /> Acceso por red *</label>
                      <select id="network_access" name="network_access" value={formData.network_access} onChange={handleInputChange} required>
                        <option value="PUBLIC">Público: desde cualquier red</option>
                        <option value="INTERNAL">Solo red de la sede</option>
                      </select>
                      <span className="form-hint">
                        {formData.network_access === 'INTERNAL'
                          ? 'Solo permite las salidas de sede configuradas: 164.163.184.19 y 164.163.184.21.'
                          : 'Puede iniciar sesión desde la sede o desde Internet.'}
                      </span>
                    </div>
                    <div className="form-group">
                      <label htmlFor="max_sessions"><Shield size={12} /> Límite de sesiones {modalMode === 'edit' && '*'}</label>
                      <input type="number" id="max_sessions" name="max_sessions"
                        value={formData.mobile_only ? '1' : formData.max_sessions}
                        onChange={handleInputChange} min="1" max="500"
                        placeholder={modalMode === 'create' ? 'Por defecto: 50 operador / 1 resto' : ''}
                        disabled={formData.mobile_only}
                        required={modalMode === 'edit' && !formData.mobile_only} />
                      <span className="form-hint">
                        {formData.mobile_only
                          ? 'Fijo en 1: el usuario solo usa su celular vinculado.'
                          : 'Dispositivos a la vez. Al superarlo se cierra la sesión más antigua.'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* ── Sección: Acceso móvil ───────────── */}
                <div className="user-form-section" style={{ marginTop: 22, marginBottom: 0 }}>
                  <div className="user-form-section-header">
                    <Smartphone size={13} /> Acceso móvil
                  </div>
                  <label className="mobile-only-toggle">
                    <input type="checkbox" name="mobile_only" checked={formData.mobile_only} onChange={handleInputChange} />
                    <span>
                      <strong>Solo app móvil</strong>
                      <span className="form-hint" style={{ fontStyle: 'normal' }}>
                        Solo podrá ingresar desde la app, en el primer celular donde inicie sesión. La web queda bloqueada para este usuario y se permite 1 sesión.
                      </span>
                    </span>
                  </label>

                  {modalMode === 'edit' && formData.mobile_only && !originalData?.mobile_only && (
                    <div className="device-warning">
                      Al guardar se cerrarán las sesiones abiertas de este usuario. Asegúrate de que ya tenga la app instalada.
                    </div>
                  )}

                  {modalMode === 'edit' && originalData?.mobile_only && (
                    <div className="device-status">
                      {selectedUser?.device_bound_at ? (
                        <>
                          <div>
                            <div className="device-status-title"><Smartphone size={14} /> {selectedUser.device_info || 'Equipo sin nombre'}</div>
                            <div className="device-status-sub">Vinculado el {formatBoundAt(selectedUser.device_bound_at)}</div>
                          </div>
                          <button type="button" className="btn-secondary" onClick={() => handleResetDevice(selectedUser)} disabled={loading}>
                            <RotateCcw size={14} /> Restablecer dispositivo
                          </button>
                        </>
                      ) : (
                        <div className="device-status-sub">Sin celular vinculado: se vinculará en su primer ingreso desde la app.</div>
                      )}
                    </div>
                  )}
                </div>

                {/* ── Sección: Horario de acceso ───────────── */}
                <div className="user-form-section" style={{ marginTop: 22, marginBottom: 0 }}>
                  <div className="user-form-section-header">
                    <Clock size={13} /> Horario de acceso
                  </div>
                  <label className="mobile-only-toggle">
                    <input type="checkbox" name="schedule_enabled" checked={formData.schedule_enabled} onChange={handleInputChange} />
                    <span>
                      <strong>Restringir horario</strong>
                      <span className="form-hint" style={{ fontStyle: 'normal' }}>
                        Solo podrá ingresar en el horario indicado (hora de Perú). Al terminar el horario se cierra su sesión, en la web y en la app.
                      </span>
                    </span>
                  </label>

                  {formData.schedule_enabled && (
                    <div className="schedule-box">
                      <div className="schedule-times">
                        <div className="form-group">
                          <label htmlFor="access_start">Desde</label>
                          <input type="time" id="access_start" name="access_start" value={formData.access_start} onChange={handleInputChange} required />
                        </div>
                        <div className="form-group">
                          <label htmlFor="access_end">Hasta</label>
                          <input type="time" id="access_end" name="access_end" value={formData.access_end} onChange={handleInputChange} required />
                        </div>
                      </div>
                      <div className="schedule-days" role="group" aria-label="Días permitidos">
                        {WEEK_DAYS.map(d => (
                          <button type="button" key={d.n} title={d.name}
                            className={`schedule-day ${formData.access_days.includes(d.n) ? 'active' : ''}`}
                            onClick={() => toggleDay(d.n)}>
                            {d.short}
                          </button>
                        ))}
                      </div>
                      <span className="form-hint">
                        {formData.access_start && formData.access_end && formData.access_end <= formData.access_start
                          ? `Turno de noche: empieza a las ${formData.access_start} del día marcado y termina a las ${formData.access_end} del día siguiente.`
                          : `Podrá ingresar de ${formData.access_start || '--:--'} a ${formData.access_end || '--:--'}, ${describeDays(formData.access_days)}.`}
                      </span>
                      {modalMode === 'edit' && (
                        <span className="form-hint">Si el nuevo horario no incluye la hora actual, su sesión se cerrará al guardar.</span>
                      )}
                    </div>
                  )}
                </div>

                {/* ── Sección: Mapa ───────────────────────── */}
                <div className="user-form-section" style={{ marginTop: 22, marginBottom: 0 }}>
                  <div className="user-form-section-header">
                    <MapPin size={13} /> Mapa
                  </div>
                  <label className="mobile-only-toggle">
                    <input type="checkbox" name="show_location_pin" checked={formData.show_location_pin} onChange={handleInputChange} />
                    <span>
                      <strong>Pin de mi ubicación</strong>
                      <span className="form-hint" style={{ fontStyle: 'normal' }}>
                        Al abrir el mapa se centra en la ubicación del usuario y muestra un pin; luego puede mover el mapa libremente y volver con el botón "Mi ubicación".
                      </span>
                    </span>
                  </label>
                </div>

              </div>

              <div className="modal-footer">
                <button type="button" onClick={closeModal} className="btn-secondary">
                  <X size={14} /> Cancelar
                </button>
                <button type="submit" className="btn-primary" disabled={loading}>
                  {loading
                    ? <><RefreshCw size={15} className="spinning" /> Guardando...</>
                    : <><Save size={15} /> {modalMode === 'create' ? 'Crear Usuario' : 'Guardar Cambios'}</>
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {sessionsUser && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon"><Monitor size={20} /></div>
                <div className="modal-header-text">
                  <h2>Sesiones abiertas</h2>
                  <p>{sessionsUser.username} · límite {sessionsUser.max_sessions ?? '-'}</p>
                </div>
              </div>
              <button onClick={closeSessionsModal} className="btn-icon"><X size={18} /></button>
            </div>

            <div className="modal-body">
              {sessionsError && (
                <div className="alert alert-error" style={{ marginBottom: 14 }}>
                  <X size={16} />
                  <span>{sessionsError}</span>
                  <button onClick={() => setSessionsError(null)} className="alert-close"><X size={14} /></button>
                </div>
              )}

              {sessionsLoading && sessions.length === 0 ? (
                <div className="loading-state">
                  <RefreshCw size={24} className="spinning" />
                  <p>Cargando sesiones...</p>
                </div>
              ) : sessions.length === 0 ? (
                <div className="device-status-sub">Este usuario no tiene sesiones abiertas.</div>
              ) : (
                <ul className="sessions-list">
                  {sessions.map(s => (
                    <li key={s.id} className="session-item">
                      <div className="session-icon">
                        {s.is_mobile ? <Smartphone size={18} /> : <Monitor size={18} />}
                      </div>
                      <div className="session-info">
                        <div className="device-status-title">
                          {s.is_mobile ? 'App móvil' : describeUserAgent(s.user_agent)}
                          {s.current && <span className="access-badge access-bound">Tu sesión actual</span>}
                        </div>
                        <div className="device-status-sub">
                          Desde {formatBoundAt(s.created_at)}{s.ip ? ` · IP ${s.ip}` : ''}
                        </div>
                      </div>
                      <button type="button" className="btn-secondary" onClick={() => handleCloseSession(s)} disabled={sessionsLoading}>
                        <LogOut size={14} /> Cerrar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" onClick={() => loadSessions(sessionsUser)} className="btn-secondary" disabled={sessionsLoading}>
                <RefreshCw size={14} className={sessionsLoading ? 'spinning' : ''} /> Actualizar
              </button>
              <button type="button" onClick={() => handleCloseSession(null)} className="btn-primary btn-close-all" disabled={sessionsLoading || sessions.length === 0}>
                <LogOut size={14} /> Cerrar todas
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GestionUsuarios;
