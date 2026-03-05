/**
 * ============================================
 * script.js - Lógica del formulario de registro
 * ============================================
 *
 * Este archivo controla el formulario de registro de ingreso/salida
 * de operarios en las plantas PTAP y PTAR de EMPUVILLA.
 *
 * Funcionalidades principales:
 * - Selección dinámica de operarios según la planta elegida
 * - Validación de ubicación GPS (geocerca) antes de registrar
 * - Envío del registro al backend (ingreso o salida)
 * - Mostrar/ocultar campo de justificación para horas extra (PTAP)
 * - Reloj en tiempo real con la hora actual
 *
 * Autor: Multivela Studio & Fotografía Rajesh
 * Versión: 2.0 - Optimizado y documentado
 */

// ==================== CONSTANTES ====================

/**
 * URL base del backend desplegado en Render.
 * Todas las peticiones API se dirigen a esta dirección.
 */
const API_URL = 'https://backend-control-operarios.onrender.com';

/**
 * Mapa de operarios asignados a cada planta.
 * Se usa para poblar dinámicamente el selector de operarios.
 */
const OPERARIOS = {
  PTAP: ['Hernan Aragon', 'Rossa Viafara', 'Jaiver Casaran', 'Arnoldo Camacho'],
  PTAR: ['Bladimir Cifuentes', 'Willington Granja', 'Rigoberto Arrechea']
};

/**
 * Hora a partir de la cual se requiere justificación
 * para salidas en la planta PTAP (17:00 = 5:00 PM).
 */
const HORA_LIMITE_JUSTIFICACION = 17;


// ==================== ELEMENTOS DEL DOM ====================

/** @type {HTMLSelectElement} Selector de planta (PTAP/PTAR) */
const plantaSelect = document.getElementById('planta');

/** @type {HTMLSelectElement} Selector de operario (dinámico según planta) */
const operarioSelect = document.getElementById('nombreOperario');

/** @type {HTMLSelectElement} Selector de tipo (ingreso/salida) */
const tipoSelect = document.getElementById('tipo');

/** @type {HTMLLabelElement} Etiqueta del campo de justificación */
const labelJustificacion = document.getElementById('labelJustificacion');

/** @type {HTMLTextAreaElement} Campo de texto para justificación de horas extra */
const justificacionTextarea = document.getElementById('justificacionExtra');

/** @type {HTMLInputElement} Campo que muestra la hora actual en tiempo real */
const horaActualInput = document.getElementById('horaActual');

/** @type {HTMLDivElement} Contenedor del estado de ubicación GPS */
const estadoGpsDiv = document.getElementById('estadoGps');

/** @type {HTMLSpanElement} Texto descriptivo del estado GPS */
const gpsTexto = document.getElementById('gpsTexto');

/** @type {HTMLSpanElement} Punto indicador visual del GPS */
const gpsDot = estadoGpsDiv.querySelector('.gps-dot');

/** @type {HTMLInputElement} Campo oculto con la latitud GPS */
const latInput = document.getElementById('lat');

/** @type {HTMLInputElement} Campo oculto con la longitud GPS */
const lngInput = document.getElementById('lng');

/** @type {HTMLFormElement} Formulario principal de registro */
const formRegistro = document.getElementById('formRegistro');

/** @type {HTMLDivElement} Contenedor de mensajes de respuesta */
const mensajeDiv = document.getElementById('mensajeRespuesta');

/** @type {HTMLButtonElement} Botón de envío del formulario */
const btnRegistrar = document.getElementById('btnRegistrar');


// ==================== ESTADO ====================

/**
 * Configuración de geocerca de la planta seleccionada.
 * Contiene: { lat, lng, radio } recibidos del backend.
 * Es `null` hasta que se seleccione una planta válida.
 */
let configPlanta = null;


// ==================== RELOJ EN TIEMPO REAL ====================

/**
 * Actualiza el campo de hora actual con la hora local del dispositivo.
 * Se ejecuta cada segundo para mantener el reloj sincronizado.
 */
function actualizarHora() {
  horaActualInput.value = new Date().toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

// Iniciar reloj: primera ejecución inmediata + intervalo cada 1 segundo
actualizarHora();
setInterval(actualizarHora, 1000);


// ==================== CAMBIO DE PLANTA ====================

/**
 * Evento: Al cambiar la planta seleccionada.
 *
 * 1. Actualiza la lista de operarios según la planta elegida
 * 2. Carga la configuración de geocerca desde el backend
 * 3. Solicita la ubicación GPS del usuario
 */
plantaSelect.addEventListener('change', async () => {
  const planta = plantaSelect.value;

  // Si no se seleccionó planta, resetear selector de operarios
  if (!planta) {
    operarioSelect.innerHTML = '<option value="">Primero selecciona una planta...</option>';
    operarioSelect.disabled = true;
    configPlanta = null;
    resetearEstadoGps();
    return;
  }

  // Poblar el selector de operarios con los de la planta elegida
  operarioSelect.innerHTML = '<option value="">Seleccione...</option>';
  OPERARIOS[planta].forEach(nombreOperario => {
    const opcion = document.createElement('option');
    opcion.value = nombreOperario;
    opcion.textContent = nombreOperario;
    operarioSelect.appendChild(opcion);
  });
  operarioSelect.disabled = false;

  // Cargar configuración de geocerca desde el servidor
  try {
    const respuesta = await fetch(`${API_URL}/api/config-planta/${planta}`);

    if (!respuesta.ok) {
      throw new Error('Respuesta no exitosa del servidor');
    }

    configPlanta = await respuesta.json();

    // Con la configuración cargada, verificar ubicación del usuario
    obtenerUbicacion();
  } catch (error) {
    console.error('Error al cargar configuración de planta:', error);
    mostrarEstadoGps('Error al cargar configuración', 'fuera');
  }
});


// ==================== JUSTIFICACIÓN DE HORAS EXTRA ====================

/**
 * Evento: Al cambiar el tipo de registro (ingreso/salida).
 *
 * Si es PTAP + salida + después de las 17:00, muestra el campo de
 * justificación porque indica que el operario trabajó horas extra.
 */
tipoSelect.addEventListener('change', () => {
  const planta = plantaSelect.value;
  const tipo = tipoSelect.value;
  const horaActual = new Date().getHours();

  // Mostrar justificación solo si: planta PTAP + tipo salida + hora >= 17:00
  const requiereJustificacion = (
    planta === 'PTAP' &&
    tipo === 'salida' &&
    horaActual >= HORA_LIMITE_JUSTIFICACION
  );

  if (requiereJustificacion) {
    labelJustificacion.classList.remove('oculto');
    justificacionTextarea.classList.remove('oculto');
  } else {
    labelJustificacion.classList.add('oculto');
    justificacionTextarea.classList.add('oculto');
    justificacionTextarea.value = ''; // Limpiar texto si se oculta
  }
});


// ==================== GEOLOCALIZACIÓN (GPS) ====================

/**
 * Calcula la distancia en metros entre dos puntos geográficos
 * usando la fórmula de Haversine.
 *
 * @param {number} lat1 - Latitud del primer punto (grados)
 * @param {number} lng1 - Longitud del primer punto (grados)
 * @param {number} lat2 - Latitud del segundo punto (grados)
 * @param {number} lng2 - Longitud del segundo punto (grados)
 * @returns {number} Distancia en metros entre los dos puntos
 */
function distanciaMetros(lat1, lng1, lat2, lng2) {
  const RADIO_TIERRA = 6371000; // Radio de la Tierra en metros
  const aRadianes = (grado) => (grado * Math.PI) / 180;

  const dLat = aRadianes(lat2 - lat1);
  const dLng = aRadianes(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aRadianes(lat1)) * Math.cos(aRadianes(lat2)) *
    Math.sin(dLng / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return RADIO_TIERRA * c;
}

/**
 * Resetea el indicador GPS a su estado inicial (buscando).
 */
function resetearEstadoGps() {
  gpsTexto.textContent = 'Selecciona una planta para verificar ubicación';
  gpsDot.className = 'gps-dot';
  estadoGpsDiv.className = 'gps-estado';
}

/**
 * Actualiza el indicador visual del GPS.
 *
 * @param {string} texto - Mensaje descriptivo del estado
 * @param {'buscando'|'dentro'|'fuera'} estado - Estado visual del punto
 */
function mostrarEstadoGps(texto, estado) {
  gpsTexto.textContent = texto;

  // Resetear clases del punto y del contenedor
  gpsDot.className = 'gps-dot';
  estadoGpsDiv.className = 'gps-estado';

  // Aplicar estado visual
  if (estado === 'dentro') {
    gpsDot.classList.add('dentro');
    estadoGpsDiv.classList.add('ok');
  } else if (estado === 'fuera') {
    gpsDot.classList.add('fuera');
    estadoGpsDiv.classList.add('error');
  } else {
    gpsDot.classList.add('buscando');
  }
}

/**
 * Solicita la ubicación GPS del dispositivo y verifica si el operario
 * está dentro de la geocerca de la planta seleccionada.
 *
 * Requiere que `configPlanta` esté cargada (con lat, lng y radio).
 */
function obtenerUbicacion() {
  // Verificar que el navegador soporte geolocalización
  if (!navigator.geolocation) {
    mostrarEstadoGps('GPS no disponible en este dispositivo', 'fuera');
    return;
  }

  // Verificar que la configuración de planta esté cargada
  if (!configPlanta) {
    mostrarEstadoGps('Selecciona una planta primero', 'buscando');
    return;
  }

  // Actualizar estado visual a "buscando"
  mostrarEstadoGps('Obteniendo ubicación...', 'buscando');

  // Solicitar posición al dispositivo
  navigator.geolocation.getCurrentPosition(
    // Callback de éxito: se obtuvo la ubicación
    (posicion) => {
      const { latitude, longitude } = posicion.coords;

      // Guardar coordenadas en campos ocultos (se envían al backend)
      latInput.value = latitude;
      lngInput.value = longitude;

      // Calcular distancia a la planta
      const distancia = distanciaMetros(
        latitude, longitude,
        configPlanta.lat, configPlanta.lng
      );

      // Verificar si está dentro del radio de geocerca
      if (distancia <= configPlanta.radio) {
        mostrarEstadoGps(
          `✓ Dentro de la zona de ${plantaSelect.value} (${distancia.toFixed(0)}m)`,
          'dentro'
        );
      } else {
        mostrarEstadoGps(
          `⚠ Fuera de zona: ${distancia.toFixed(0)}m (máx: ${configPlanta.radio}m)`,
          'fuera'
        );
      }
    },
    // Callback de error: no se pudo obtener la ubicación
    (error) => {
      console.error('Error de geolocalización:', error);
      mostrarEstadoGps('Error al obtener ubicación GPS', 'fuera');
    },
    // Opciones de geolocalización
    {
      enableHighAccuracy: true, // Solicitar máxima precisión
      timeout: 15000,           // Máximo 15 segundos de espera
      maximumAge: 0             // Siempre obtener posición fresca
    }
  );
}


// ==================== ENVÍO DEL FORMULARIO ====================

/**
 * Muestra un mensaje de respuesta en la interfaz.
 *
 * @param {string} texto - El texto del mensaje
 * @param {'exito'|'error'|'info'} tipo - Tipo de mensaje (determina el color)
 * @param {boolean} [autoOcultar=false] - Si es true, oculta el mensaje después de 4s
 */
function mostrarMensaje(texto, tipo, autoOcultar = false) {
  mensajeDiv.textContent = texto;
  mensajeDiv.className = `mensaje ${tipo}`;

  if (autoOcultar) {
    setTimeout(() => {
      mensajeDiv.className = 'mensaje';
    }, 4000);
  }
}

/**
 * Evento: Al enviar el formulario de registro.
 *
 * Recopila los datos del formulario, valida que estén completos,
 * envía la solicitud al backend y muestra el resultado.
 */
formRegistro.addEventListener('submit', async (evento) => {
  // Prevenir recarga de la página
  evento.preventDefault();

  // Recopilar datos del formulario
  const datos = {
    planta: plantaSelect.value,
    nombreOperario: operarioSelect.value,
    tipo: tipoSelect.value,
    lat: parseFloat(latInput.value),
    lng: parseFloat(lngInput.value),
    justificacionExtra: justificacionTextarea.value.trim()
  };

  // Validar que todos los campos obligatorios estén completos
  if (!datos.planta || !datos.nombreOperario || !datos.tipo) {
    mostrarMensaje('⚠️ Completa todos los campos del formulario', 'error');
    return;
  }

  // Validar que se tenga ubicación GPS
  if (!datos.lat || !datos.lng || isNaN(datos.lat) || isNaN(datos.lng)) {
    mostrarMensaje('⚠️ Se requiere ubicación GPS para registrar', 'error');
    return;
  }

  // Mostrar estado de carga
  mostrarMensaje('⏳ Registrando...', 'info');
  btnRegistrar.classList.add('cargando');
  btnRegistrar.textContent = '⏳ Enviando...';

  try {
    // Enviar datos al backend
    const respuesta = await fetch(`${API_URL}/api/registro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos)
    });

    const resultado = await respuesta.json();

    // Verificar si el servidor respondió con error
    if (!respuesta.ok) {
      mostrarMensaje('❌ ' + resultado.mensaje, 'error');
      return;
    }

    // Registro exitoso: mostrar confirmación
    const mensajeTurno = resultado.turno ? ` (Turno: ${resultado.turno})` : '';
    mostrarMensaje(`✅ ¡REGISTRO EXITOSO!${mensajeTurno}`, 'exito', true);

    // Limpiar el selector de tipo después de un registro exitoso
    setTimeout(() => {
      tipoSelect.value = '';
      // Ocultar campo de justificación si estaba visible
      labelJustificacion.classList.add('oculto');
      justificacionTextarea.classList.add('oculto');
      justificacionTextarea.value = '';
    }, 3000);

  } catch (error) {
    // Error de red (sin conexión, servidor caído, etc.)
    console.error('Error al enviar registro:', error);
    mostrarMensaje('❌ Error de conexión con el servidor', 'error');

  } finally {
    // Restaurar estado del botón (pase lo que pase)
    btnRegistrar.classList.remove('cargando');
    btnRegistrar.textContent = '✅ Registrar';
  }
});
