// Motor tarifario BT5B residencial (Luz del Sur, Lima Sur; Pluz, Lima Norte).
// Función pura: recibe datos versionados y consumo en kWh, devuelve el recibo por conceptos.
// Todos los precios del pliego incluyen IGV. Cada línea se redondea a dos decimales (R7).

export const LIMITE_TRAMO1 = 30;
export const LIMITE_FOSE = 140;

// Redondeo a céntimos, robusto frente a errores binarios (p. ej. 1.005).
export function r2(x) {
  if (x === null || x === undefined || Number.isNaN(x)) return null;
  const s = Math.sign(x) || 1;
  return (s * Math.round(Math.abs(x) * 100 + 1e-7)) / 100;
}

export function validarKwh(k) {
  if (typeof k !== 'number' || !Number.isFinite(k) || k < 0) {
    throw new Error(`Consumo inválido: ${k}. Debe ser un número de kWh mayor o igual a 0.`);
  }
  if (!Number.isInteger(k)) {
    throw new Error(`El recibo factura kWh enteros (R19); se recibió ${k}.`);
  }
}

// R1. Tramo. El hogar excluido del FOSE va al tramo alto desde el primer kWh.
export function tramoDe(k, fose = 'con') {
  if (fose === 'excluido') return 'excluido';
  if (k <= LIMITE_TRAMO1) return 'hasta30';
  if (k <= LIMITE_FOSE) return '31a140';
  return 'mas140';
}

export const NOMBRE_TRAMO = {
  hasta30: '0 a 30 kWh',
  '31a140': '31 a 140 kWh',
  mas140: 'más de 140 kWh',
  excluido: 'hogar excluido del FOSE (tramo alto)',
};

// R2. Energía facturada (con el FOSE ya incorporado en el pliego).
export function energiaSinRedondeo(pliego, k, fose = 'con') {
  const e = pliego.energia;
  const t = tramoDe(k, fose);
  if (t === 'hasta30') return k * e.precioTramo1;
  if (t === '31a140') return e.montoPrimeros30 + (k - LIMITE_TRAMO1) * e.precioExceso;
  return k * e.precioAlto;
}

// Energía "progresiva": cada kWh al precio del escalón en que cae, sin pérdida del FOSE.
// Sirve para separar el costo de la energía que suman los aparatos del efecto de perder el FOSE.
export function energiaProgresiva(pliego, k, fose = 'con') {
  const e = pliego.energia;
  if (fose === 'excluido') return k * e.precioAlto;
  const t1 = Math.min(k, LIMITE_TRAMO1);
  const t2 = Math.min(Math.max(k - LIMITE_TRAMO1, 0), LIMITE_FOSE - LIMITE_TRAMO1);
  const t3 = Math.max(k - LIMITE_FOSE, 0);
  return t1 * e.precioTramo1 + t2 * e.precioExceso + t3 * e.precioAlto;
}

// Energía a precio base (sin descuento ni recargo FOSE) y efecto FOSE, como en la matriz de la auditoría.
export function energiaPrecioBase(pliego, k) {
  return k * pliego.energia.precioExceso;
}

// R3. Cargo fijo del tramo.
export function cargoFijo(pliego, k, fose = 'con') {
  const t = tramoDe(k, fose);
  return t === 'mas140' || t === 'excluido' ? pliego.cargoFijo.mas140 : pliego.cargoFijo.hasta140;
}

// R4. Alumbrado público por rango; los límites pertenecen al rango inferior.
export function alumbrado(pliego, k) {
  let desde = 0;
  for (const r of pliego.alumbrado.rangos) {
    if (k <= r.hasta) return { monto: r.monto, desde, hasta: r.hasta, disponible: true };
    desde = r.hasta;
  }
  return { monto: null, desde, hasta: null, disponible: false };
}

// R5. Mantenimiento y reposición mensual de la conexión.
export function mantenimientoReposicion(cargos, conexion = 'aerea') {
  const c = cargos.mantenimientoReposicion.porConexion[conexion];
  if (!c) throw new Error(`Tipo de conexión desconocido: ${conexion}`);
  return { mantenimiento: c.mantenimiento, reposicion: c.reposicion };
}

// R6. Aporte por electrificación rural: k × 2/1000 de UIT por MWh.
export function aporteRural(cargos, k, anio = 2026) {
  const a = cargos.aporteRural;
  const uit = a.uit[String(anio)];
  if (!uit) return { monto: null, porKwh: null, aviso: `No hay UIT cargada para ${anio}.` };
  const porKwh = (a.fraccionUITporMWh * uit) / 1000;
  return { monto: k * porKwh, porKwh, aviso: null };
}

// Función principal: recibo por conceptos.
export function calcularRecibo({ pliego, cargos, kWh, fose = 'con', conexion = 'aerea', anio = 2026 }) {
  validarKwh(kWh);
  if (!['con', 'excluido'].includes(fose)) throw new Error(`Estado FOSE inválido: ${fose}`);
  const tramo = tramoDe(kWh, fose);
  const alum = alumbrado(pliego, kWh);
  const mr = mantenimientoReposicion(cargos, conexion);
  const ap = aporteRural(cargos, kWh, anio);

  const lineas = {
    cargoFijo: r2(cargoFijo(pliego, kWh, fose)),
    energia: r2(energiaSinRedondeo(pliego, kWh, fose)),
    alumbrado: alum.disponible ? r2(alum.monto) : null,
    mantenimiento: r2(mr.mantenimiento),
    reposicion: r2(mr.reposicion),
    aporteRural: ap.monto === null ? null : r2(ap.monto),
  };

  const avisos = [];
  if (!alum.disponible) {
    avisos.push({ codigo: 'T1', texto: `No hay monto de alumbrado público cargado para más de ${alum.desde} kWh en ${pliego.nombre}. El total queda incompleto.` });
  }
  if (ap.aviso) avisos.push({ codigo: 'T2', texto: ap.aviso });

  const completo = lineas.alumbrado !== null && lineas.aporteRural !== null;
  const subtotalVerificado = lineas.alumbrado === null ? null : r2(lineas.cargoFijo + lineas.energia + lineas.alumbrado);
  const cargosAdicionales = lineas.aporteRural === null ? null : r2(lineas.mantenimiento + lineas.reposicion + lineas.aporteRural);
  const total = completo ? r2(subtotalVerificado + cargosAdicionales) : null;

  const base = r2(energiaPrecioBase(pliego, kWh));
  return {
    kWh,
    fose,
    conexion,
    tramo,
    nombreTramo: NOMBRE_TRAMO[tramo],
    lineas,
    energiaPrecioBase: base,
    efectoFOSE: r2(lineas.energia - base),
    alumbradoRango: { desde: alum.desde, hasta: alum.hasta },
    subtotalVerificado,
    cargosAdicionales,
    total,
    completo,
    estados: {
      cargoFijo: 'validado',
      energia: 'validado',
      alumbrado: alum.disponible ? 'validado' : 'no_disponible',
      mantenimiento: cargos.mantenimientoReposicion.estado,
      reposicion: cargos.mantenimientoReposicion.estado,
      aporteRural: cargos.aporteRural.estado, // pendiente: IGV y UIT 2027
    },
    pliego: { version: pliego.version, empresa: pliego.empresa, nombre: pliego.nombre, sector: pliego.sector, vigencia: pliego.vigencia, alumbradoDesde: pliego.alumbrado.vigenciaDesde },
    avisos,
  };
}

// R13. Pliego vigente en una fecha (AAAA-MM-DD). Si la fecha pasa la vigencia, usa el último y avisa.
export function elegirPliego(pliegos, empresa, fecha) {
  const propios = pliegos.filter((p) => p.empresa === empresa).sort((a, b) => a.vigencia.desde.localeCompare(b.vigencia.desde));
  if (!propios.length) throw new Error(`No hay pliegos cargados para ${empresa}`);
  const vigente = propios.find((p) => p.vigencia.desde <= fecha && fecha <= p.vigencia.hasta);
  if (vigente) return { pliego: vigente, vigente: true, aviso: null };
  const anteriores = propios.filter((p) => p.vigencia.desde <= fecha);
  const usado = anteriores.length ? anteriores[anteriores.length - 1] : propios[0];
  return {
    pliego: usado,
    vigente: false,
    aviso: `No hay un pliego cargado de ${usado.nombre} vigente el ${fecha}; se usa el del ${usado.vigencia.desde} (vigente hasta el ${usado.vigencia.hasta}).`,
  };
}

// Controles automáticos del procedimiento mensual, antes de publicar un pliego nuevo.
export function controlesPliego(pliego, fose) {
  const e = pliego.energia;
  const f = fose.factorRecargo;
  const out = [];
  const add = (control, ok, detalle) => out.push({ control, ok, detalle });
  const ratio = e.precioTramo1 / e.precioExceso;
  add('precio del primer tramo ≈ 70% del exceso (descuento 30%)', Math.abs(ratio - (1 - fose.descuentoLey31429.tramo1Porcentaje)) < 0.005, `razón ${ratio.toFixed(4)}`);
  add('monto de 30 kWh = 30 × precio del primer tramo', r2(30 * e.precioTramo1) === e.montoPrimeros30, `${r2(30 * e.precioTramo1)} vs ${e.montoPrimeros30}`);
  const descuento9 = r2(30 * e.precioExceso - e.montoPrimeros30);
  add('rebaja del tramo medio ≈ 9 kWh a precio de exceso (Ley 31429)', Math.abs(descuento9 - fose.descuentoLey31429.tramo2kWh * e.precioExceso) < 0.05, `${descuento9} vs ${r2(9 * e.precioExceso)}`);
  const alto = Math.round(e.precioExceso * f * 10000) / 10000;
  add(`precio alto = exceso × factor de recargo ${f}`, Math.abs(alto - e.precioAlto) < 0.00005, `${alto} vs ${e.precioAlto}`);
  const cf = r2(pliego.cargoFijo.hasta140 * f);
  add(`cargo fijo alto ≈ cargo fijo bajo × ${f} (tolerancia S/ 0.01)`, Math.abs(cf - pliego.cargoFijo.mas140) <= 0.0100001, `${cf} vs ${pliego.cargoFijo.mas140}`);
  const montos = pliego.alumbrado.rangos.map((r) => r.monto);
  add('montos de alumbrado crecientes por rango', montos.every((m, i) => i === 0 || m > montos[i - 1]), montos.join(' < '));
  const limites = pliego.alumbrado.rangos.map((r) => r.hasta);
  add('límites de alumbrado crecientes', limites.every((m, i) => i === 0 || m > limites[i - 1]), limites.join(', '));
  return out;
}
