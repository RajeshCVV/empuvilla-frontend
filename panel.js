/**
 * ============================================
 * panel.js - Panel Administrativo EMPUVILLA
 * ============================================
 *
 * Este archivo controla toda la lógica del panel de administración:
 *
 * 1. LOGIN: Autenticación simple con credenciales fijas
 * 2. REPORTES: Consulta de horas trabajadas por operario (PTAP/PTAR)
 * 3. CÁLCULO DE PAGOS: Liquidación basada en horas normales, extra,
 *    dominicales y nocturnas según la legislación colombiana
 * 4. PERMISOS: Registro, consulta y eliminación de permisos
 * 5. EXPORTAR EXCEL: Generación de reportes Excel con estilos (ExcelJS)
 *
 * Autor: Multivela Studio & Fotografía Rajesh
 * Versión: 2.0 - Optimizado y documentado
 */


// ============================================
// CONSTANTES DE CONFIGURACIÓN
// ============================================

/**
 * URL base del backend desplegado en Render.
 * Todas las peticiones fetch() apuntan a esta URL.
 */
const API_URL = 'https://backend-control-operarios.onrender.com';

/**
 * Credenciales de acceso al panel administrativo.
 * NOTA: En producción, esto debería manejarse con un sistema
 * de autenticación seguro (JWT, OAuth, etc.).
 */
const USUARIO_PERMITIDO = 'admin';
const PASSWORD_PERMITIDO = 'empuvilla2025';

/**
 * Salarios base mensuales por operario y planta.
 * Se usan para calcular el valor de la hora de trabajo.
 *
 * El valor de la hora se obtiene dividiendo entre HORAS_MENSUALES_BASE.
 */
const SALARIOS = {
  PTAP: {
    'Hernan Aragon': 1423500,
    'Rossa Viafara': 1423500,
    'Jaiver Casaran': 1423500,
    'Arnoldo Camacho': 1423500,
  },
  PTAR: {
    'Bladimir Cifuentes': 1423500,
    'Willington Granja': 1423500,
    'Rigoberto Arrechea': 1423500,
  }
};

/**
 * Constantes laborales según legislación colombiana 2025.
 *
 * HORAS_MENSUALES_BASE: Total de horas consideradas en un mes para calcular valor/hora
 * HORAS_SEMANALES_PTAR: Límite semanal para PTAR (sobre esto son horas extra)
 * RECARGO_HORA_EXTRA: Multiplicador del 25% sobre valor/hora normal
 * RECARGO_DOMINICAL: Multiplicador del 75% sobre valor/hora normal
 * RECARGO_NOCTURNO: Multiplicador del 35% sobre valor/hora normal (19:00-06:00)
 */
const HORAS_MENSUALES_BASE = 240;
const HORAS_SEMANALES_PTAR = 45;
const RECARGO_HORA_EXTRA = 1.25;
const RECARGO_DOMINICAL = 1.75;
const RECARGO_NOCTURNO = 1.35;

/**
 * Mapa de operarios por planta.
 * Se usa para poblar los selectores dinámicamente.
 */
const OPERARIOS = {
  PTAP: ['Hernan Aragon', 'Rossa Viafara', 'Jaiver Casaran', 'Arnoldo Camacho'],
  PTAR: ['Bladimir Cifuentes', 'Willington Granja', 'Rigoberto Arrechea']
};


// ============================================
// ELEMENTOS DEL DOM
// ============================================

// --- Secciones principales ---
const seccionLogin = document.getElementById('seccionLogin');
const seccionReporte = document.getElementById('seccionReporte');
const seccionPermisos = document.getElementById('seccionPermisos');

// --- Login ---
const mensajeLogin = document.getElementById('mensajeLogin');
const btnLogin = document.getElementById('btnLogin');

// --- Reportes ---
const btnConsultar = document.getElementById('btnConsultar');
const btnEliminar = document.getElementById('btnEliminar');
const btnMostrarPermisos = document.getElementById('btnMostrarPermisos');
const plantaReporte = document.getElementById('plantaReporte');
const operarioReporte = document.getElementById('operarioReporte');
const fechaDesde = document.getElementById('fechaDesde');
const fechaHasta = document.getElementById('fechaHasta');
const resumenDiv = document.getElementById('resumen');
const tablaDetalleDiv = document.getElementById('tablaDetalle');

// --- Permisos ---
const btnRegistrarPermiso = document.getElementById('btnRegistrarPermiso');
const plantaPermiso = document.getElementById('plantaPermiso');
const operarioPermiso = document.getElementById('operarioPermiso');
const fechaPermisoInput = document.getElementById('fechaPermiso');
const horasPermisoInput = document.getElementById('horasPermiso');
const motivoPermisoInput = document.getElementById('motivoPermiso');
const mensajePermiso = document.getElementById('mensajePermiso');
const listaPermisosDiv = document.getElementById('listaPermisos');


// ============================================
// ESTADO GLOBAL
// ============================================

/**
 * Almacena los datos del último reporte consultado.
 * Se usa para la exportación a Excel (para no tener que consultar de nuevo).
 */
let datosReporteActual = null;


// ============================================
// FUNCIONES AUXILIARES
// ============================================

/**
 * Formatea un número como moneda colombiana (COP).
 * Ejemplo: 1423500 → "$1.423.500"
 *
 * @param {number} valor - Valor numérico a formatear
 * @returns {string} Valor formateado con separador de miles y signo $
 */
function formatMoneda(valor) {
  return '$' + Math.round(valor).toLocaleString('es-CO');
}

/**
 * Formatea horas con 2 decimales.
 * Ejemplo: 7.5 → "7.50"
 *
 * @param {number} horas - Cantidad de horas
 * @returns {string} Horas formateadas con 2 decimales
 */
function formatHoras(horas) {
  return Number(horas).toFixed(2);
}

/**
 * Crea HTML para una fila de pago en el resumen de liquidación.
 *
 * @param {string} concepto - Descripción del concepto (ej: "Horas normales")
 * @param {string} detalle - Detalle del cálculo (ej: "40 h × $5,931")
 * @param {number} valor - Valor en pesos del pago
 * @param {string} colorClase - Clase CSS para el color del valor (azul, amarillo, morado)
 * @returns {string} HTML de la fila de pago
 */
function crearFilaPago(concepto, detalle, valor, colorClase) {
  return `
    <div class="pago-row">
      <span>${concepto} (${detalle}):</span>
      <strong class="pago-valor ${colorClase}">${formatMoneda(valor)}</strong>
    </div>
  `;
}

/**
 * Crea HTML para una tarjeta de métrica individual.
 *
 * @param {string} etiqueta - Texto de la etiqueta (ej: "Total trabajadas")
 * @param {string} valor - Valor a mostrar (ej: "40.00 h")
 * @param {string} [claseColor=''] - Clase CSS adicional para el color
 * @returns {string} HTML de la tarjeta de métrica
 */
function crearMetricCard(etiqueta, valor, claseColor = '') {
  return `
    <div class="metric-card">
      <div class="metric-label">${etiqueta}</div>
      <div class="metric-value ${claseColor}">${valor}</div>
    </div>
  `;
}

/**
 * Puebla un selector HTML con los operarios de la planta seleccionada.
 *
 * @param {HTMLSelectElement} selector - Elemento select a poblar
 * @param {string} planta - Código de planta ('PTAP' o 'PTAR')
 */
function poblarOperarios(selector, planta) {
  if (!planta) {
    selector.innerHTML = '<option value="">Primero selecciona planta...</option>';
    return;
  }

  selector.innerHTML = '<option value="">Seleccione...</option>';
  OPERARIOS[planta].forEach(nombre => {
    const opcion = document.createElement('option');
    opcion.value = nombre;
    opcion.textContent = nombre;
    selector.appendChild(opcion);
  });
}

/**
 * Muestra una notificación flotante temporal de éxito.
 *
 * @param {string} texto - Texto del mensaje
 */
function mostrarNotificacion(texto) {
  const notificacion = document.createElement('div');
  notificacion.textContent = texto;
  notificacion.style.cssText = `
    position: fixed; top: 20px; right: 20px;
    background: linear-gradient(135deg, #22c55e, #16a34a);
    color: white; padding: 14px 24px;
    border-radius: 12px; font-weight: 600;
    box-shadow: 0 8px 25px rgba(34,197,94,0.3);
    z-index: 9999; font-family: 'Inter', sans-serif;
    font-size: 14px;
    animation: slideInNotification 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  `;

  // Insertar keyframes de animación si no existen
  if (!document.getElementById('notif-styles')) {
    const style = document.createElement('style');
    style.id = 'notif-styles';
    style.textContent = `
      @keyframes slideInNotification {
        from { opacity: 0; transform: translateX(40px) scale(0.95); }
        to { opacity: 1; transform: translateX(0) scale(1); }
      }
    `;
    document.head.appendChild(style);
  }

  document.body.appendChild(notificacion);
  setTimeout(() => {
    notificacion.style.opacity = '0';
    notificacion.style.transition = 'opacity 0.3s ease';
    setTimeout(() => notificacion.remove(), 300);
  }, 3000);
}


// ============================================
// LOGIN
// ============================================

/**
 * Evento: Autenticación del usuario.
 * Compara usuario y contraseña con las credenciales definidas.
 * Si es correcto, oculta el login y muestra la sección de reportes.
 */
btnLogin.addEventListener('click', () => {
  const usuario = document.getElementById('usuario').value.trim();
  const password = document.getElementById('password').value.trim();

  if (usuario === USUARIO_PERMITIDO && password === PASSWORD_PERMITIDO) {
    mensajeLogin.textContent = '✅ Ingreso exitoso';
    mensajeLogin.className = 'resultado ok';
    seccionLogin.classList.add('oculto');
    seccionReporte.classList.remove('oculto');
  } else {
    mensajeLogin.textContent = '❌ Usuario o contraseña incorrectos';
    mensajeLogin.className = 'resultado error';
  }
});

// Permitir login con Enter desde el campo de contraseña
document.getElementById('password').addEventListener('keypress', (e) => {
  if (e.key === 'Enter') btnLogin.click();
});


// ============================================
// SELECTORES DINÁMICOS DE PLANTA/OPERARIO
// ============================================

/**
 * Al cambiar la planta en reportes, actualiza la lista de operarios.
 */
plantaReporte.addEventListener('change', () => {
  poblarOperarios(operarioReporte, plantaReporte.value);
});

/**
 * Al cambiar la planta en permisos, actualiza la lista de operarios.
 */
plantaPermiso.addEventListener('change', () => {
  poblarOperarios(operarioPermiso, plantaPermiso.value);
});


// ============================================
// CONSULTAR REPORTE DE HORAS
// ============================================

/**
 * Evento: Consultar reporte de horas del operario seleccionado.
 *
 * Envía una petición GET al backend con los filtros (planta, operario,
 * fecha desde/hasta) y renderiza el resultado según el tipo de planta.
 */
btnConsultar.addEventListener('click', async () => {
  const planta = plantaReporte.value;
  const operario = operarioReporte.value;
  const desde = fechaDesde.value;
  const hasta = fechaHasta.value;

  // Validar que todos los filtros estén completos
  if (!planta || !operario || !desde || !hasta) {
    resumenDiv.textContent = '⚠️ Completa todos los campos para consultar';
    resumenDiv.className = 'resultado error';
    return;
  }

  try {
    // Construir URL con parámetros de consulta
    const url = `${API_URL}/api/reporte-horas?operario=${encodeURIComponent(operario)}&planta=${planta}&desde=${desde}&hasta=${hasta}`;
    const respuesta = await fetch(url);
    const datos = await respuesta.json();

    // Verificar respuesta del servidor
    if (!respuesta.ok) {
      resumenDiv.textContent = datos.mensaje || 'Error al obtener reporte';
      resumenDiv.className = 'resultado error';
      return;
    }

    // Guardar datos para exportación Excel posterior
    datosReporteActual = datos;

    // Renderizar según tipo de planta
    if (planta === 'PTAP') {
      mostrarReportePTAP(datos);
    } else {
      mostrarReportePTAR(datos);
    }
  } catch (error) {
    console.error('Error al consultar reporte:', error);
    resumenDiv.textContent = '❌ Error de conexión con el servidor';
    resumenDiv.className = 'resultado error';
  }
});


// ============================================
// RENDERIZADO DE REPORTE PTAP
// ============================================

/**
 * Renderiza el reporte de horas para la planta PTAP.
 *
 * Incluye: salario base, horas normales/extra/dominicales,
 * cálculo de pago con recargos, y tabla de detalle diario.
 *
 * @param {Object} data - Datos del reporte recibidos del backend
 */
function mostrarReportePTAP(data) {
  // --- Calcular valores de pago ---
  const salarioBase = SALARIOS.PTAP[data.operario] || 0;
  const valorHoraNormal = salarioBase / HORAS_MENSUALES_BASE;
  const valorHoraExtra = valorHoraNormal * RECARGO_HORA_EXTRA;
  const valorHoraDominical = valorHoraNormal * RECARGO_DOMINICAL;

  const pagoNormal = data.horasNormales * valorHoraNormal;
  const pagoExtra = data.horasExtra * valorHoraExtra;
  const pagoDominical = data.horasDominicales * valorHoraDominical;
  const pagoTotal = pagoNormal + pagoExtra + pagoDominical;
  const horasNetas = data.totalHoras - data.horasPermiso;

  // --- Renderizar resumen con tarjetas de métricas ---
  resumenDiv.className = 'resultado';
  resumenDiv.innerHTML = `
    <!-- Botón de exportar Excel -->
    <div style="text-align: right; margin-bottom: 16px;">
      <button onclick="exportarExcel()" class="btn btn-success">📥 Exportar a Excel</button>
    </div>

    <!-- Resumen de horas en tarjetas -->
    <div class="card">
      <h3>📊 PTAP - Resumen de Horas</h3>
      <div class="metrics-grid">
        ${crearMetricCard('Operario', data.operario)}
        ${crearMetricCard('Período', `${data.desde} a ${data.hasta}`)}
        ${crearMetricCard('Salario base', formatMoneda(salarioBase))}
        ${crearMetricCard('Total trabajadas', `${formatHoras(data.totalHoras)} h`, 'accent')}
        ${crearMetricCard('Horas normales', `${formatHoras(data.horasNormales)} h`)}
        ${crearMetricCard('Horas extra', `${formatHoras(data.horasExtra)} h`, 'warning')}
        ${crearMetricCard('Horas dominicales', `${formatHoras(data.horasDominicales)} h`, 'purple')}
        ${crearMetricCard('⚠️ Horas permiso', `${formatHoras(data.horasPermiso)} h`, 'warning')}
        ${crearMetricCard('✅ Horas netas', `${formatHoras(horasNetas)} h`, 'success')}
      </div>
    </div>

    <!-- Cálculo de pago / liquidación -->
    <div class="card">
      <h3>💰 Cálculo de Pago</h3>
      ${crearFilaPago('Horas normales', `${formatHoras(data.horasNormales)} h × ${formatMoneda(valorHoraNormal)}`, pagoNormal, 'azul')}
      ${crearFilaPago('Horas extra +25%', `${formatHoras(data.horasExtra)} h × ${formatMoneda(valorHoraExtra)}`, pagoExtra, 'amarillo')}
      ${crearFilaPago('Horas dominicales +75%', `${formatHoras(data.horasDominicales)} h × ${formatMoneda(valorHoraDominical)}`, pagoDominical, 'morado')}
      <div class="pago-row pago-total">
        <span>TOTAL A PAGAR:</span>
        <strong>${formatMoneda(pagoTotal)}</strong>
      </div>
    </div>
  `;

  // --- Tabla de detalle diario ---
  if (data.detalle && data.detalle.length > 0) {
    tablaDetalleDiv.innerHTML = `
      <div class="card">
        <h3>📅 Detalle por Día</h3>
        <div class="tabla-wrapper">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Domingo</th>
                <th>H. Normales</th>
                <th>H. Extra</th>
                <th>H. Dominicales</th>
              </tr>
            </thead>
            <tbody>
              ${data.detalle.map(fila => `
                <tr>
                  <td>${fila.fecha}</td>
                  <td>${fila.domingo ? 'Sí' : 'No'}</td>
                  <td>${formatHoras(fila.horasNormalesDia)}</td>
                  <td>${formatHoras(fila.horasExtraDia)}</td>
                  <td>${formatHoras(fila.horasDominicalesDia)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    tablaDetalleDiv.innerHTML = '';
  }
}


// ============================================
// RENDERIZADO DE REPORTE PTAR
// ============================================

/**
 * Renderiza el reporte de horas para la planta PTAR.
 *
 * Similar a PTAP pero incluye horas nocturnas (+35%) en lugar
 * de dominicales, y el detalle es por semana (no por día).
 *
 * @param {Object} data - Datos del reporte recibidos del backend
 */
function mostrarReportePTAR(data) {
  // --- Calcular valores de pago ---
  const salarioBase = SALARIOS.PTAR[data.operario] || 0;
  const valorHoraNormal = salarioBase / HORAS_MENSUALES_BASE;
  const valorHoraExtra = valorHoraNormal * RECARGO_HORA_EXTRA;
  const valorHoraNocturna = valorHoraNormal * RECARGO_NOCTURNO;

  const pagoNormal = data.horasNormales * valorHoraNormal;
  const pagoExtra = data.horasExtra * valorHoraExtra;
  const pagoNocturno = data.horasNocturnas * valorHoraNocturna;
  const pagoTotal = pagoNormal + pagoExtra + pagoNocturno;
  const horasNetas = data.totalHoras - data.horasPermiso;

  // --- Renderizar resumen con tarjetas de métricas ---
  resumenDiv.className = 'resultado';
  resumenDiv.innerHTML = `
    <div style="text-align: right; margin-bottom: 16px;">
      <button onclick="exportarExcel()" class="btn btn-success">📥 Exportar a Excel</button>
    </div>

    <div class="card">
      <h3>🌙 PTAR - Resumen de Horas</h3>
      <div class="metrics-grid">
        ${crearMetricCard('Operario', data.operario)}
        ${crearMetricCard('Período', `${data.desde} a ${data.hasta}`)}
        ${crearMetricCard('Salario base', formatMoneda(salarioBase))}
        ${crearMetricCard('Total trabajadas', `${formatHoras(data.totalHoras)} h`, 'accent')}
        ${crearMetricCard('Horas normales', `${formatHoras(data.horasNormales)} h (máx 45h/sem)`)}
        ${crearMetricCard('Horas extra', `${formatHoras(data.horasExtra)} h (>45h/sem)`, 'warning')}
        ${crearMetricCard('🌙 Horas nocturnas', `${formatHoras(data.horasNocturnas)} h (19-06h)`, 'purple')}
        ${crearMetricCard('⚠️ Horas permiso', `${formatHoras(data.horasPermiso)} h`, 'warning')}
        ${crearMetricCard('✅ Horas netas', `${formatHoras(horasNetas)} h`, 'success')}
      </div>
    </div>

    <div class="card">
      <h3>💰 Cálculo de Pago</h3>
      ${crearFilaPago('Horas normales', `${formatHoras(data.horasNormales)} h × ${formatMoneda(valorHoraNormal)}`, pagoNormal, 'azul')}
      ${crearFilaPago('Horas extra +25%', `${formatHoras(data.horasExtra)} h × ${formatMoneda(valorHoraExtra)}`, pagoExtra, 'amarillo')}
      ${crearFilaPago('Horas nocturnas +35%', `${formatHoras(data.horasNocturnas)} h × ${formatMoneda(valorHoraNocturna)}`, pagoNocturno, 'morado')}
      <div class="pago-row pago-total">
        <span>TOTAL A PAGAR:</span>
        <strong>${formatMoneda(pagoTotal)}</strong>
      </div>
    </div>
  `;

  // --- Tabla de detalle semanal ---
  if (data.detalleSemanas && data.detalleSemanas.length > 0) {
    tablaDetalleDiv.innerHTML = `
      <div class="card">
        <h3>📆 Detalle por Semana</h3>
        <div class="tabla-wrapper">
          <table>
            <thead>
              <tr>
                <th>Semana</th>
                <th>Total horas</th>
                <th>Normales</th>
                <th>Extra</th>
                <th>Nocturnas</th>
              </tr>
            </thead>
            <tbody>
              ${data.detalleSemanas.map(sem => `
                <tr>
                  <td>${sem.inicio} a ${sem.fin}</td>
                  <td>${formatHoras(sem.horasTotales)}</td>
                  <td>${formatHoras(sem.horasNormales)}</td>
                  <td>${formatHoras(sem.horasExtra)}</td>
                  <td>${formatHoras(sem.horasNocturnas)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    tablaDetalleDiv.innerHTML = '';
  }
}


// ============================================
// ELIMINAR REGISTROS POR RANGO
// ============================================

/**
 * Evento: Eliminar registros de un operario en un rango de fechas.
 *
 * Pide confirmación antes de ejecutar la eliminación.
 * Envía una petición DELETE al backend con los datos del operario.
 */
btnEliminar.addEventListener('click', async () => {
  const planta = plantaReporte.value;
  const operario = operarioReporte.value;
  const desde = fechaDesde.value;
  const hasta = fechaHasta.value;

  if (!planta || !operario || !desde || !hasta) {
    resumenDiv.textContent = '⚠️ Completa todos los campos';
    resumenDiv.className = 'resultado error';
    return;
  }

  // Confirmación de seguridad (acción destructiva)
  const confirmado = confirm(
    `¿Eliminar TODOS los registros de ${operario} (${planta}) entre ${desde} y ${hasta}?\n\nEsta acción no se puede deshacer.`
  );
  if (!confirmado) return;

  try {
    const respuesta = await fetch(`${API_URL}/api/registros-rango`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operario, planta, desde, hasta }),
    });

    const datos = await respuesta.json();

    if (!respuesta.ok) {
      resumenDiv.textContent = datos.mensaje || 'Error al eliminar';
      resumenDiv.className = 'resultado error';
      return;
    }

    resumenDiv.textContent = `✅ Se eliminaron ${datos.eliminados} registros correctamente`;
    resumenDiv.className = 'resultado ok';
    tablaDetalleDiv.innerHTML = '';
  } catch (error) {
    console.error('Error al eliminar registros:', error);
    resumenDiv.textContent = '❌ Error de conexión';
    resumenDiv.className = 'resultado error';
  }
});


// ============================================
// GESTIÓN DE PERMISOS
// ============================================

/**
 * Evento: Navegar de reportes a la sección de permisos.
 */
btnMostrarPermisos.addEventListener('click', () => {
  seccionReporte.classList.add('oculto');
  seccionPermisos.classList.remove('oculto');
  cargarPermisos();
});

/**
 * Evento: Registrar un nuevo permiso para un operario.
 *
 * Recopila los datos del formulario de permisos y los envía al backend.
 */
btnRegistrarPermiso.addEventListener('click', async () => {
  const planta = plantaPermiso.value;
  const operario = operarioPermiso.value;
  const fecha = fechaPermisoInput.value;
  const horas = horasPermisoInput.value;
  const motivo = motivoPermisoInput.value.trim();

  // Validar campos obligatorios
  if (!planta || !operario || !fecha || !horas || !motivo) {
    mensajePermiso.textContent = '⚠️ Completa todos los campos';
    mensajePermiso.className = 'resultado error';
    return;
  }

  try {
    const respuesta = await fetch(`${API_URL}/api/permisos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombreOperario: operario,
        planta,
        fechaPermiso: fecha,
        horasPermiso: parseFloat(horas),
        motivo,
      }),
    });

    const datos = await respuesta.json();

    if (!respuesta.ok) {
      mensajePermiso.textContent = datos.mensaje || 'Error al registrar';
      mensajePermiso.className = 'resultado error';
      return;
    }

    // Éxito: limpiar formulario y recargar lista
    mensajePermiso.textContent = '✅ Permiso registrado exitosamente';
    mensajePermiso.className = 'resultado ok';
    horasPermisoInput.value = '';
    motivoPermisoInput.value = '';
    cargarPermisos();
  } catch (error) {
    console.error('Error al registrar permiso:', error);
    mensajePermiso.textContent = '❌ Error de conexión';
    mensajePermiso.className = 'resultado error';
  }
});

/**
 * Carga y muestra los permisos del mes actual para
 * el operario y planta seleccionados.
 */
async function cargarPermisos() {
  const planta = plantaPermiso.value;
  const operario = operarioPermiso.value;

  if (!planta || !operario) {
    listaPermisosDiv.innerHTML = `<p style="color: var(--text-muted);">Selecciona planta y operario para ver permisos</p>`;
    return;
  }

  // Construir rango del mes actual
  const ahora = new Date();
  const año = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const desde = `${año}-${mes}-01`;
  const hasta = `${año}-${mes}-31`; // 31 cubre cualquier mes

  try {
    const url = `${API_URL}/api/permisos?operario=${encodeURIComponent(operario)}&planta=${planta}&desde=${desde}&hasta=${hasta}`;
    const respuesta = await fetch(url);
    const permisos = await respuesta.json();

    if (!respuesta.ok) {
      listaPermisosDiv.innerHTML = `<p class="resultado error">Error al cargar permisos</p>`;
      return;
    }

    // Si no hay permisos en el mes
    if (!Array.isArray(permisos) || permisos.length === 0) {
      listaPermisosDiv.innerHTML = `<p style="color: var(--text-muted);">Sin permisos registrados este mes</p>`;
      return;
    }

    // Calcular total de horas de permiso
    const totalHoras = permisos.reduce((suma, p) => suma + p.horasPermiso, 0);

    // Renderizar tabla de permisos
    listaPermisosDiv.innerHTML = `
      <div class="metric-card" style="margin-bottom: 12px;">
        <div class="metric-label">Total horas permiso</div>
        <div class="metric-value accent">${formatHoras(totalHoras)} h</div>
      </div>
      <div class="tabla-wrapper">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Horas</th>
              <th>Motivo</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            ${permisos.map(permiso => `
              <tr>
                <td>${permiso.fechaPermiso}</td>
                <td>${permiso.horasPermiso}</td>
                <td>${permiso.motivo}</td>
                <td>
                  <button onclick="eliminarPermiso('${permiso._id}')" class="btn btn-danger btn-sm">
                    Eliminar
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (error) {
    console.error('Error al cargar permisos:', error);
    listaPermisosDiv.innerHTML = `<p class="resultado error">❌ Error de conexión</p>`;
  }
}

/**
 * Elimina un permiso por su ID de MongoDB.
 * Pide confirmación antes de ejecutar.
 *
 * @param {string} id - ID del permiso en la base de datos
 */
window.eliminarPermiso = async function (id) {
  if (!confirm('¿Eliminar este permiso?')) return;

  try {
    const respuesta = await fetch(`${API_URL}/api/permisos/${id}`, {
      method: 'DELETE',
    });

    if (!respuesta.ok) {
      alert('Error al eliminar el permiso');
      return;
    }

    mensajePermiso.textContent = '✅ Permiso eliminado';
    mensajePermiso.className = 'resultado ok';
    cargarPermisos(); // Recargar la lista
  } catch (error) {
    console.error('Error al eliminar permiso:', error);
    alert('Error de conexión');
  }
};

// Recargar permisos al cambiar de operario
operarioPermiso.addEventListener('change', cargarPermisos);


// ============================================
// EXPORTAR A EXCEL (ExcelJS + FileSaver)
// ============================================

/**
 * Exporta el reporte actual a un archivo Excel (.xlsx) con estilos.
 *
 * Genera un libro de Excel con:
 * - Hoja 1: Resumen de horas y liquidación de pago
 * - Hoja 2: Detalle diario (PTAP) o semanal (PTAR)
 *
 * Usa la librería ExcelJS para crear el archivo y FileSaver para descargarlo.
 */
window.exportarExcel = async function () {
  if (!datosReporteActual) {
    alert('Primero consulta un reporte antes de exportar');
    return;
  }

  const data = datosReporteActual;
  const workbook = new ExcelJS.Workbook();

  // Generar hojas según el tipo de planta
  if (data.planta === 'PTAP') {
    crearExcelPTAP(workbook, data);
  } else {
    crearExcelPTAR(workbook, data);
  }

  // Generar archivo y descargar
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const nombreArchivo = `Reporte_${data.planta}_${data.operario.replace(/\s+/g, '_')}_${data.desde}_${data.hasta}.xlsx`;
  saveAs(blob, nombreArchivo);

  mostrarNotificacion('✅ Excel descargado correctamente');
};


// ============================================
// ESTILOS DE EXCEL - Constantes reutilizables
// ============================================

/** Estilo para títulos principales del Excel */
const EXCEL_ESTILO_TITULO = {
  font: { bold: true, size: 16, color: { argb: 'FFFFFFFF' } },
  alignment: { horizontal: 'center', vertical: 'middle' },
};

/** Estilo para subtítulos del Excel */
const EXCEL_ESTILO_SUBTITULO = {
  font: { bold: true, size: 12, color: { argb: 'FFE5E7EB' } },
  alignment: { horizontal: 'center', vertical: 'middle' },
};

/** Estilo para headers de tablas del Excel */
const EXCEL_ESTILO_HEADER = {
  font: { bold: true, color: { argb: 'FFFFFFFF' } },
  fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } },
};

/** Estilo para fila de total del Excel */
const EXCEL_ESTILO_TOTAL = {
  font: { bold: true, color: { argb: 'FFFFFFFF' } },
  fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16A34A' } },
};

/**
 * Aplica estilos a una fila de sección del Excel.
 *
 * @param {Object} ws - Hoja de trabajo de ExcelJS
 * @param {Object} fila - Fila a estilizar
 * @param {number} numCols - Número de columnas para merge
 */
function estiloSeccionExcel(ws, fila, numCols) {
  fila.font = { bold: true, color: { argb: 'FFE5E7EB' } };
  fila.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111827' } };
  ws.mergeCells(`A${fila.number}:${String.fromCharCode(64 + numCols)}${fila.number}`);
}


// ============================================
// CREAR EXCEL PTAP
// ============================================

/**
 * Crea las hojas del Excel para un reporte de planta PTAP.
 *
 * @param {Object} workbook - Libro de trabajo ExcelJS
 * @param {Object} data - Datos del reporte
 */
function crearExcelPTAP(workbook, data) {
  const salarioBase = SALARIOS.PTAP[data.operario] || 0;
  const valorHoraNormal = salarioBase / HORAS_MENSUALES_BASE;
  const valorHoraExtra = valorHoraNormal * RECARGO_HORA_EXTRA;
  const valorHoraDominical = valorHoraNormal * RECARGO_DOMINICAL;

  const pagoNormal = data.horasNormales * valorHoraNormal;
  const pagoExtra = data.horasExtra * valorHoraExtra;
  const pagoDominical = data.horasDominicales * valorHoraDominical;
  const pagoTotal = pagoNormal + pagoExtra + pagoDominical;
  const horasNetas = (data.totalHoras - data.horasPermiso).toFixed(2);

  // ===== HOJA 1: Resumen y Liquidación =====
  const ws = workbook.addWorksheet('Resumen');
  ws.columns = [
    { header: '', key: 'col1', width: 35 },
    { header: '', key: 'col2', width: 20 },
    { header: '', key: 'col3', width: 18 },
    { header: '', key: 'col4', width: 18 },
  ];

  // Título principal
  ws.mergeCells('A1:D1');
  const titulo1 = ws.getCell('A1');
  titulo1.value = 'EMPUVILLA S.A. E.S.P. - PTAP';
  Object.assign(titulo1, EXCEL_ESTILO_TITULO);
  titulo1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };

  // Subtítulo
  ws.mergeCells('A2:D2');
  const titulo2 = ws.getCell('A2');
  titulo2.value = 'REPORTE DE HORAS TRABAJADAS Y LIQUIDACIÓN';
  Object.assign(titulo2, EXCEL_ESTILO_SUBTITULO);
  titulo2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111827' } };

  // Información general
  ws.addRow([]);
  const infoRow = ws.addRow(['INFORMACIÓN GENERAL']);
  estiloSeccionExcel(ws, infoRow, 4);

  ws.addRow(['Operario:', data.operario]);
  ws.addRow(['Planta:', 'PTAP']);
  ws.addRow(['Período:', `${data.desde} a ${data.hasta}`]);
  ws.addRow(['Fecha generación:', new Date().toLocaleDateString('es-CO')]);
  ws.addRow(['Salario base:', salarioBase.toLocaleString('es-CO')]);
  ws.addRow([]);

  // Resumen de horas
  const resumenRow = ws.addRow(['RESUMEN DE HORAS']);
  estiloSeccionExcel(ws, resumenRow, 4);

  const headerHoras = ws.addRow(['Concepto', 'Cantidad (h)']);
  Object.assign(headerHoras, EXCEL_ESTILO_HEADER);

  ws.addRow(['Total trabajadas', data.totalHoras]);
  ws.addRow(['Horas normales', data.horasNormales]);
  ws.addRow(['Horas extra', data.horasExtra]);
  ws.addRow(['Horas dominicales', data.horasDominicales]);
  ws.addRow(['Horas permiso', data.horasPermiso]);
  ws.addRow(['Horas netas', horasNetas]);
  ws.addRow([]);

  // Liquidación
  const liqRow = ws.addRow(['LIQUIDACIÓN']);
  estiloSeccionExcel(ws, liqRow, 4);

  const headerLiq = ws.addRow(['Concepto', 'Horas', 'Valor/hora', 'Subtotal']);
  Object.assign(headerLiq, EXCEL_ESTILO_HEADER);

  ws.addRow(['Horas normales', data.horasNormales, Math.round(valorHoraNormal).toLocaleString('es-CO'), Math.round(pagoNormal).toLocaleString('es-CO')]);
  ws.addRow(['Horas extra (+25%)', data.horasExtra, Math.round(valorHoraExtra).toLocaleString('es-CO'), Math.round(pagoExtra).toLocaleString('es-CO')]);
  ws.addRow(['Horas dominicales (+75%)', data.horasDominicales, Math.round(valorHoraDominical).toLocaleString('es-CO'), Math.round(pagoDominical).toLocaleString('es-CO')]);
  ws.addRow([]);

  const totalRow = ws.addRow(['TOTAL A PAGAR', '', '', Math.round(pagoTotal).toLocaleString('es-CO')]);
  Object.assign(totalRow, EXCEL_ESTILO_TOTAL);

  // ===== HOJA 2: Detalle Diario =====
  if (data.detalle && data.detalle.length > 0) {
    const wsDet = workbook.addWorksheet('Detalle Diario');
    wsDet.columns = [
      { header: 'Fecha', key: 'fecha', width: 15 },
      { header: 'Domingo', key: 'dom', width: 10 },
      { header: 'H. Normales', key: 'hn', width: 15 },
      { header: 'H. Extra', key: 'he', width: 12 },
      { header: 'H. Dominicales', key: 'hd', width: 18 },
      { header: 'Total', key: 'tot', width: 12 },
    ];

    const tituloDet = wsDet.addRow(['DETALLE DIARIO - PTAP']);
    wsDet.mergeCells('A1:F1');
    Object.assign(tituloDet, {
      alignment: { horizontal: 'center' },
      ...EXCEL_ESTILO_TITULO
    });
    tituloDet.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };

    wsDet.addRow(['Operario:', data.operario]);
    wsDet.addRow([]);
    const header = wsDet.getRow(4);
    Object.assign(header, EXCEL_ESTILO_HEADER);

    for (const d of data.detalle) {
      const totalDia = d.horasNormalesDia + d.horasExtraDia + d.horasDominicalesDia;
      wsDet.addRow([
        d.fecha,
        d.domingo ? 'Sí' : 'No',
        d.horasNormalesDia.toFixed(2),
        d.horasExtraDia.toFixed(2),
        d.horasDominicalesDia.toFixed(2),
        totalDia.toFixed(2),
      ]);
    }

    wsDet.addRow([]);
    const totales = wsDet.addRow([
      'TOTALES', '',
      data.horasNormales.toFixed(2),
      data.horasExtra.toFixed(2),
      data.horasDominicales.toFixed(2),
      data.totalHoras.toFixed(2),
    ]);
    Object.assign(totales, EXCEL_ESTILO_TOTAL);
  }
}


// ============================================
// CREAR EXCEL PTAR
// ============================================

/**
 * Crea las hojas del Excel para un reporte de planta PTAR.
 *
 * @param {Object} workbook - Libro de trabajo ExcelJS
 * @param {Object} data - Datos del reporte
 */
function crearExcelPTAR(workbook, data) {
  const salarioBase = SALARIOS.PTAR[data.operario] || 0;
  const valorHoraNormal = salarioBase / HORAS_MENSUALES_BASE;
  const valorHoraExtra = valorHoraNormal * RECARGO_HORA_EXTRA;
  const valorHoraNocturna = valorHoraNormal * RECARGO_NOCTURNO;

  const pagoNormal = data.horasNormales * valorHoraNormal;
  const pagoExtra = data.horasExtra * valorHoraExtra;
  const pagoNocturno = data.horasNocturnas * valorHoraNocturna;
  const pagoTotal = pagoNormal + pagoExtra + pagoNocturno;
  const horasNetas = (data.totalHoras - data.horasPermiso).toFixed(2);

  // ===== HOJA 1: Resumen y Liquidación =====
  const ws = workbook.addWorksheet('Resumen');
  ws.columns = [
    { header: '', key: 'col1', width: 35 },
    { header: '', key: 'col2', width: 20 },
    { header: '', key: 'col3', width: 20 },
    { header: '', key: 'col4', width: 20 },
  ];

  ws.mergeCells('A1:D1');
  const titulo1 = ws.getCell('A1');
  titulo1.value = 'EMPUVILLA S.A. E.S.P. - PTAR';
  Object.assign(titulo1, EXCEL_ESTILO_TITULO);
  titulo1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };

  ws.mergeCells('A2:D2');
  const titulo2 = ws.getCell('A2');
  titulo2.value = 'REPORTE DE HORAS TRABAJADAS Y LIQUIDACIÓN';
  Object.assign(titulo2, EXCEL_ESTILO_SUBTITULO);
  titulo2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF020617' } };

  ws.addRow([]);
  const infoRow = ws.addRow(['INFORMACIÓN GENERAL']);
  estiloSeccionExcel(ws, infoRow, 4);

  ws.addRow(['Operario:', data.operario]);
  ws.addRow(['Planta:', 'PTAR']);
  ws.addRow(['Período:', `${data.desde} a ${data.hasta}`]);
  ws.addRow(['Fecha generación:', new Date().toLocaleDateString('es-CO')]);
  ws.addRow(['Salario base:', salarioBase.toLocaleString('es-CO')]);
  ws.addRow([]);

  const resumenRow = ws.addRow(['RESUMEN DE HORAS']);
  estiloSeccionExcel(ws, resumenRow, 4);

  const headerHoras = ws.addRow(['Concepto', 'Cantidad (h)']);
  Object.assign(headerHoras, EXCEL_ESTILO_HEADER);

  ws.addRow(['Total trabajadas', data.totalHoras]);
  ws.addRow(['Horas normales (hasta 45h/sem)', data.horasNormales]);
  ws.addRow(['Horas extra (sobre 45h/sem)', data.horasExtra]);
  ws.addRow(['Horas nocturnas (19:00-06:00)', data.horasNocturnas]);
  ws.addRow(['Horas permiso', data.horasPermiso]);
  ws.addRow(['Horas netas', horasNetas]);
  ws.addRow([]);

  const liqRow = ws.addRow(['LIQUIDACIÓN']);
  estiloSeccionExcel(ws, liqRow, 4);

  const headerLiq = ws.addRow(['Concepto', 'Horas', 'Valor/hora', 'Subtotal']);
  Object.assign(headerLiq, EXCEL_ESTILO_HEADER);

  ws.addRow(['Horas normales', data.horasNormales, Math.round(valorHoraNormal).toLocaleString('es-CO'), Math.round(pagoNormal).toLocaleString('es-CO')]);
  ws.addRow(['Horas extra (+25%)', data.horasExtra, Math.round(valorHoraExtra).toLocaleString('es-CO'), Math.round(pagoExtra).toLocaleString('es-CO')]);
  ws.addRow(['Horas nocturnas (+35%)', data.horasNocturnas, Math.round(valorHoraNocturna).toLocaleString('es-CO'), Math.round(pagoNocturno).toLocaleString('es-CO')]);
  ws.addRow([]);

  const totalRow = ws.addRow(['TOTAL A PAGAR', '', '', Math.round(pagoTotal).toLocaleString('es-CO')]);
  Object.assign(totalRow, EXCEL_ESTILO_TOTAL);

  // ===== HOJA 2: Detalle Semanal =====
  if (data.detalleSemanas && data.detalleSemanas.length > 0) {
    const wsDet = workbook.addWorksheet('Detalle Semanal');
    wsDet.columns = [
      { header: 'Semana', key: 'sem', width: 25 },
      { header: 'Total horas', key: 'tot', width: 15 },
      { header: 'Normales', key: 'hn', width: 12 },
      { header: 'Extra', key: 'he', width: 12 },
      { header: 'Nocturnas', key: 'hnoc', width: 12 },
    ];

    const tituloDet = wsDet.addRow(['DETALLE POR SEMANA - PTAR']);
    wsDet.mergeCells('A1:E1');
    Object.assign(tituloDet, {
      alignment: { horizontal: 'center' },
      ...EXCEL_ESTILO_TITULO
    });
    tituloDet.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };

    wsDet.addRow(['Operario:', data.operario]);
    wsDet.addRow(['Límite semanal: 45 horas']);
    wsDet.addRow([]);

    const header = wsDet.getRow(5);
    Object.assign(header, EXCEL_ESTILO_HEADER);

    for (const sem of data.detalleSemanas) {
      wsDet.addRow([
        `${sem.inicio} a ${sem.fin}`,
        sem.horasTotales.toFixed(2),
        sem.horasNormales.toFixed(2),
        sem.horasExtra.toFixed(2),
        sem.horasNocturnas.toFixed(2),
      ]);
    }

    wsDet.addRow([]);
    const totales = wsDet.addRow([
      'TOTALES',
      data.totalHoras.toFixed(2),
      data.horasNormales.toFixed(2),
      data.horasExtra.toFixed(2),
      data.horasNocturnas.toFixed(2),
    ]);
    Object.assign(totales, EXCEL_ESTILO_TOTAL);
  }
}
