// Capa de escenarios: consumo por equipo, proyección del próximo recibo, desglose del aumento,
// advertencias, modo rápido, opciones de consumo y comparación de recibos.
// Regla de oro (R11): nunca multiplicar kWh adicionales por un precio promedio; siempre se recalcula el recibo completo.

import { calcularRecibo, r2, energiaProgresiva, LIMITE_FOSE } from './motor.js';

const DIA_MS = 86400000;
function aFecha(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
export function sumarDias(iso, n) {
  return new Date(aFecha(iso) + n * DIA_MS).toISOString().slice(0, 10);
}

// Días de uso de un rango de fechas (inclusive) que caen dentro del periodo de facturación.
export function diasEnPeriodo(inicioPeriodo, diasPeriodo, desde, hasta) {
  if (!inicioPeriodo || !desde || !hasta || !(diasPeriodo > 0)) return 0;
  const ini = aFecha(inicioPeriodo);
  const fin = ini + (diasPeriodo - 1) * DIA_MS;
  const a = Math.max(ini, aFecha(desde));
  const b = Math.min(fin, aFecha(hasta));
  return b < a ? 0 : Math.round((b - a) / DIA_MS) + 1;
}

// Sugerencia editable para luces navideñas: diciembre del año en que empieza el periodo.
export function sugerenciaLuces(inicioPeriodo, cfg = { desdeMesDia: '12-01', hastaMesDia: '12-31' }) {
  const anio = Number(inicioPeriodo.slice(0, 4));
  return { desde: `${anio}-${cfg.desdeMesDia}`, hasta: `${anio}-${cfg.hastaMesDia}` };
}

// R9 y R10. Consumo de un equipo en el periodo.
export function consumoEquipo(eq, diasPeriodo) {
  const cantidad = eq.cantidad ?? 1;
  const metodo = eq.metodo ?? 'potencia';
  const pedidos = eq.dias ?? diasPeriodo;
  const dias = Math.min(Math.max(pedidos, 0), diasPeriodo);
  const avisos = [];
  if (pedidos > diasPeriodo) avisos.push(`${eq.nombre ?? 'Equipo'}: los días de uso se limitaron a los ${diasPeriodo} días del periodo.`);
  const horas = Math.max(0, (eq.horasDia ?? 0) - (eq.horasPrevias ?? 0));
  let kWhDia = 0;
  let error = null;
  switch (metodo) {
    case 'potencia':
      if (!(eq.potenciaW > 0)) error = 'Falta la potencia en vatios.';
      else kWhDia = (cantidad * eq.potenciaW * horas) / 1000;
      break;
    case 'medido_kwh_hora':
      if (!(eq.kWhPorHora > 0)) error = 'Falta el consumo medido en kWh por hora.';
      else kWhDia = cantidad * eq.kWhPorHora * horas;
      break;
    case 'medido_kwh_dia':
      if (!(eq.kWhPorDia > 0)) error = 'Falta el consumo medido en kWh por día.';
      else kWhDia = eq.yaIncluido ? 0 : cantidad * eq.kWhPorDia;
      break;
    case 'etiqueta_kwh_anio':
      if (!(eq.kWhAnio > 0)) error = 'Faltan los kWh al año de la etiqueta.';
      else kWhDia = eq.yaIncluido ? 0 : (cantidad * eq.kWhAnio) / 365;
      break;
    default:
      error = `Método desconocido: ${metodo}`;
  }
  return {
    id: eq.id,
    nombre: eq.nombre,
    categoria: eq.categoria,
    metodo,
    dias,
    horasEfectivas: horas,
    kWh: error ? 0 : kWhDia * dias,
    ilustrativo: eq.origen === 'referencia',
    supuesto: eq.origen === 'referencia' ? eq.supuesto ?? null : null,
    error,
    avisos,
  };
}

function lineasDelta(a, b) {
  const d = {};
  for (const k of Object.keys(a.lineas)) d[k] = a.lineas[k] === null || b.lineas[k] === null ? null : r2(b.lineas[k] - a.lineas[k]);
  return d;
}

// Separa el aumento en: días, costo de la energía de los aparatos, cambio de FOSE/tramo, cargo fijo, alumbrado y aporte rural.
export function descomponerAumento(pliego, anterior, sinAparatos, proximo) {
  if (!anterior.completo || !sinAparatos.completo || !proximo.completo) return null;
  const dAp = lineasDelta(sinAparatos, proximo);
  const costoEnergiaAparatos = r2(energiaProgresiva(pliego, proximo.kWh, proximo.fose) - energiaProgresiva(pliego, sinAparatos.kWh, sinAparatos.fose));
  const cambioFOSE = r2(dAp.energia - costoEnergiaAparatos);
  const efectoDias = r2(sinAparatos.total - anterior.total);
  const efectoAparatos = r2(proximo.total - sinAparatos.total);
  const aumento = r2(proximo.total - anterior.total);
  const partes = {
    efectoDias,
    costoEnergiaAparatos,
    cambioFOSE,
    cambioCargoFijo: dAp.cargoFijo,
    cambioAlumbrado: dAp.alumbrado,
    cambioAporteRural: dAp.aporteRural,
  };
  const suma = r2(Object.values(partes).reduce((s, v) => s + v, 0));
  return { ...partes, efectoAparatos, aumento, cuadra: Math.abs(suma - aumento) < 0.005, aumentoSubtotal: r2(proximo.subtotalVerificado - anterior.subtotalVerificado) };
}

function advertencias({ anterior, sinAparatos, proximo, fose, desglose, reciboFn, flags }) {
  const out = [];
  const foseCon = fose !== 'excluido';
  if (foseCon && sinAparatos.kWh <= LIMITE_FOSE && proximo.kWh > LIMITE_FOSE && desglose) {
    const monto = r2(desglose.cambioFOSE + desglose.cambioCargoFijo);
    out.push({ codigo: 'A1', nivel: 'alerta', monto, texto: `Al pasar de 140 kWh pierdes el descuento FOSE en todo tu consumo. Este recibo subiría S/ ${monto.toFixed(2)} solo por eso.` });
  }
  if (foseCon && proximo.kWh >= 130 && proximo.kWh <= LIMITE_FOSE) {
    const b140 = reciboFn(140, 'con');
    const b141 = reciboFn(141, 'con');
    const n = LIMITE_FOSE + 1 - proximo.kWh;
    const costo = b140.completo && b141.completo ? r2(b141.total - b140.total) : null;
    out.push({ codigo: 'A2', nivel: 'info', monto: costo, texto: `Estás a ${n} kWh de pasar los 140 kWh. El kWh que cruce ese límite cuesta S/ ${costo?.toFixed(2)} con tu distribuidora, porque se pierde el FOSE.` });
  }
  if (flags?.advertenciaFOSE2028 && foseCon && proximo.kWh > LIMITE_FOSE) {
    out.push({ codigo: 'A3', nivel: 'info', texto: 'Si tu promedio de enero a marzo de 2027 supera 140 kWh, la norma te excluye del FOSE en 2028 aunque el resto del año consumas menos.' });
  }
  if (fose === 'excluido') {
    out.push({ codigo: 'A4', nivel: 'info', texto: 'Calculado como hogar sin descuento FOSE: todo el consumo va al precio y cargo fijo del tramo alto. Pasa en manzanas de estrato alto o medio alto, por consumo de verano o por pedido del usuario.' });
  }
  if (fose === 'no_se' && proximo.kWh <= LIMITE_FOSE) {
    out.push({ codigo: 'A5', nivel: 'info', texto: 'No sabes si tu recibo tiene el descuento FOSE: te mostramos el resultado con y sin descuento.' });
  }
  if (sinAparatos.alumbradoRango.hasta !== proximo.alumbradoRango.hasta && sinAparatos.lineas.alumbrado !== null && proximo.lineas.alumbrado !== null) {
    out.push({ codigo: 'A6', nivel: 'info', texto: `El alumbrado público sube de S/ ${sinAparatos.lineas.alumbrado.toFixed(2)} a S/ ${proximo.lineas.alumbrado.toFixed(2)}.` });
  }
  return out;
}

// R8, R11, R12. Proyección del próximo recibo con los equipos sumados.
export function proyectar({ pliego, cargos, anio = 2026, recibo, diasProximo = 30, fose = 'con', conexion = 'aerea', equipos = [], flags = {} }) {
  if (!Number.isInteger(recibo?.kWh) || recibo.kWh < 0) throw new Error('El recibo anterior debe tener kWh enteros.');
  if (!(recibo.dias > 0)) throw new Error('El recibo anterior debe tener días del periodo.');
  if (!(diasProximo > 0)) throw new Error('Faltan los días del próximo periodo.');
  const foseCalc = fose === 'no_se' ? 'con' : fose;
  const reciboFn = (k, f = foseCalc) => calcularRecibo({ pliego, cargos, kWh: k, fose: f, conexion, anio });

  const consumos = equipos.map((e) => consumoEquipo(e, diasProximo));
  const adicionalExacto = consumos.reduce((s, c) => s + c.kWh, 0);
  const consumoDiario = recibo.kWh / recibo.dias;
  const baseProx = consumoDiario * diasProximo;
  const kBase = Math.round(baseProx);
  const kProx = Math.round(baseProx + adicionalExacto);

  const anterior = reciboFn(recibo.kWh);
  const sinAparatos = reciboFn(kBase);
  const proximo = reciboFn(kProx);
  const desglose = descomponerAumento(pliego, anterior, sinAparatos, proximo);

  // Reparto del costo de la energía de los aparatos, proporcional a sus kWh.
  const porEquipo = consumos
    .map((c) => ({ ...c, kWh1: Math.round(c.kWh * 10) / 10, costoEnergia: desglose && adicionalExacto > 0 ? r2((desglose.costoEnergiaAparatos * c.kWh) / adicionalExacto) : 0 }))
    .sort((a, b) => b.kWh - a.kWh);

  const res = {
    modo: 'preciso',
    fose,
    foseCalculo: foseCalc,
    consumoDiario,
    diasProximo,
    kWhAdicionalExacto: adicionalExacto,
    kWhAdicional: kProx - kBase,
    anterior,
    sinAparatos,
    proximo,
    desglose,
    aumento: desglose ? desglose.aumento : null,
    porEquipo,
    ilustrativo: consumos.some((c) => c.ilustrativo),
    supuestos: consumos.filter((c) => c.ilustrativo && c.supuesto).map((c) => c.supuesto),
    errores: consumos.filter((c) => c.error).map((c) => ({ id: c.id, nombre: c.nombre, error: c.error })),
    avisos: [...consumos.flatMap((c) => c.avisos), ...anterior.avisos, ...proximo.avisos].filter((v, i, a) => a.findIndex((x) => JSON.stringify(x) === JSON.stringify(v)) === i),
  };
  res.advertencias = advertencias({ anterior, sinAparatos, proximo, fose, desglose, reciboFn, flags });
  if (fose === 'no_se') {
    const alt = proyectar({ pliego, cargos, anio, recibo, diasProximo, fose: 'excluido', conexion, equipos, flags });
    res.sinFOSE = { anterior: alt.anterior, proximo: alt.proximo, aumento: alt.aumento, desglose: alt.desglose };
  }
  return res;
}

// ---------- Modo rápido (desarrollado; oculto al público hasta validar con recibos reales) ----------

export function toleranciaRecibo(monto, cfg = { soles: 2, porcentaje: 0.03 }) {
  return Math.max(cfg.soles, cfg.porcentaje * monto);
}

// R14. Del monto pagado a kWh, invirtiendo el recibo completo por búsqueda (el recibo no es continuo en 140 kWh).
export function montoAKwh({ pliego, cargos, anio = 2026, monto, fose = 'con', conexion = 'aerea', tolerancia, kMax = 1500 }) {
  const tol = tolerancia ?? toleranciaRecibo(monto);
  const estados = fose === 'no_se' ? ['con', 'excluido'] : [fose];
  const cands = [];
  let mejor = null;
  let incompletos = 0;
  let debajo = null;
  let encima = null;
  for (let k = 0; k <= kMax; k++) {
    for (const f of estados) {
      const r = calcularRecibo({ pliego, cargos, kWh: k, fose: f, conexion, anio });
      if (!r.completo) { incompletos++; continue; }
      const diff = Math.abs(r.total - monto);
      if (diff <= tol) cands.push({ k, fose: f, total: r.total });
      if (!mejor || diff < mejor.diff) mejor = { k, fose: f, total: r.total, diff };
      if (r.total <= monto && (!debajo || r.total > debajo.total)) debajo = { k, fose: f, total: r.total };
      if (r.total >= monto && (!encima || r.total < encima.total)) encima = { k, fose: f, total: r.total };
    }
  }
  const avisos = ['Conversión de soles a kWh en validación: deuda, intereses u otros cargos del recibo la distorsionan.'];
  if (!cands.length) {
    if (debajo && encima && debajo.k <= 140 && encima.k > 140) {
      avisos.push(`El monto cae entre el recibo de ${debajo.k} kWh (S/ ${debajo.total.toFixed(2)}) y el de ${encima.k} kWh (S/ ${encima.total.toFixed(2)}): ningún consumo da ese monto, quizá por otros cargos. Ingresa los kWh del recibo.`);
    } else if (incompletos) {
      avisos.push('El monto puede corresponder a un consumo para el que falta el alumbrado público en los datos cargados.');
    }
    return { ok: false, tolerancia: tol, cercanos: [debajo, encima].filter(Boolean), avisos };
  }
  const ks = cands.map((c) => c.k);
  return { ok: true, kWhMin: Math.min(...ks), kWhMax: Math.max(...ks), kWhMejor: mejor.k, tolerancia: tol, candidatos: cands.length, avisos };
}

// Valores de referencia de aires acondicionados desde modelos reales con ficha peruana.
export function referenciaAire(catalogo, tipo, capacidad) {
  const cat = catalogo.categorias.find((c) => c.id === 'aire');
  const tipos = cat.tiposQueAgrupan?.[tipo] ?? [tipo];
  const delTipo = cat.modelos.filter((m) => tipos.includes(m.tipo) && m.potenciaW > 0);
  const notaInverter = 'La potencia nominal de un inverter es un techo: a carga parcial consume menos, y ninguna ficha informa su consumo promedio en un hogar de Lima.';
  const notaConv = 'Potencia declarada en la ficha mientras el compresor funciona; el consumo real depende de cuánto tiempo esté encendido el compresor.';
  const exactos = delTipo.filter((m) => m.capacidadBTUh === capacidad);
  if (exactos.length) {
    const ws = exactos.map((m) => m.potenciaW);
    const incluyeInverter = exactos.some((m) => m.tipo.includes('inverter'));
    return { ok: true, derivada: false, modelos: exactos, minW: Math.min(...ws), maxW: Math.max(...ws), esTecho: incluyeInverter, nota: incluyeInverter ? notaInverter : notaConv };
  }
  // Sin ficha para esa capacidad: se deriva con la eficiencia (W de frío por W eléctrico) que declaran
  // las fichas reales del mismo tipo: W = BTU/h × 0.29307 ÷ eficiencia (R15).
  if (!delTipo.length) return { ok: false, motivo: 'No hay ficha peruana registrada para este tipo de aire. Ingresa la potencia de la etiqueta.', modelos: [] };
  const efic = delTipo.map((m) => ((m.capacidadNominalBTUh ?? m.capacidadBTUh) * 0.29307107) / m.potenciaW);
  const w = (e) => Math.round((capacidad * 0.29307107) / e / 10) * 10;
  const incluyeInverter = delTipo.some((m) => m.tipo.includes('inverter'));
  return {
    ok: true,
    derivada: true,
    modelos: delTipo,
    minW: w(Math.max(...efic)),
    maxW: w(Math.min(...efic)),
    esTecho: incluyeInverter,
    nota: `Sin ficha peruana para ${capacidad.toLocaleString('en-US')} BTU/h: estimado con la eficiencia de fichas reales del mismo tipo. ${incluyeInverter ? notaInverter : notaConv}`,
  };
}

// Referencia para ventiladores y otros equipos. Devuelve null si el tipo exige potencia manual.
export function referenciaEquipo(catalogo, categoriaId, tipoId) {
  const cat = catalogo.categorias.find((c) => c.id === categoriaId);
  if (!cat) return null;
  if (cat.requierePotenciaManual) return null;
  const tipo = cat.tipos.find((t) => t.id === tipoId);
  if (tipo?.requierePotenciaManual) return null;
  const ref = tipo?.referencia ?? cat.referencia;
  if (!ref) return null;
  const fuente = catalogo.fuentesGenerales?.[ref.fuente];
  return { potenciaW: ref.potenciaW, etiqueta: ref.etiqueta ?? 'referencia genérica de Osinergmin', fuente, estado: ref.estado ?? 'referencia' };
}

// Rango del modo rápido: recorre el rango de kWh base y los extremos de potencia de cada equipo.
// El aumento no es monótono en el consumo base (por el FOSE), por eso se recorre cada kWh del rango.
export function proyectarRango({ recibo, equipos, ...resto }) {
  const kMin = recibo.kWhMin ?? recibo.kWh;
  const kMax = recibo.kWhMax ?? recibo.kWh;
  const conPot = (lado) => equipos.map((e) => ({ ...e, potenciaW: lado === 'min' ? e.potenciaMinW ?? e.potenciaW : e.potenciaMaxW ?? e.potenciaW, origen: e.origen }));
  let min = null;
  let max = null;
  for (let k = kMin; k <= kMax; k++) {
    for (const lado of ['min', 'max']) {
      const p = proyectar({ ...resto, recibo: { kWh: k, dias: recibo.dias ?? 30 }, equipos: conPot(lado) });
      if (p.aumento === null) return { ok: false, motivo: 'Falta un dato tarifario (alumbrado) para parte del rango.' };
      if (!min || p.aumento < min.aumento) min = p;
      if (!max || p.aumento > max.aumento) max = p;
    }
  }
  return {
    ok: true,
    aumentoMin: min.aumento,
    aumentoMax: max.aumento,
    proximoMin: min.proximo.total,
    proximoMax: max.proximo.total,
    kWhProximoMin: min.proximo.kWh,
    kWhProximoMax: max.proximo.kWh,
    kWhAdicionalMin: min.kWhAdicional,
    kWhAdicionalMax: max.kWhAdicional,
    escenarioMin: min,
    escenarioMax: max,
  };
}

// ---------- Opciones de consumo (reemplaza "Quedarme en 140 kWh") ----------
// Compara el plan con alternativas razonables. No busca un umbral ni sugiere dejar de refrescarse.

// Arma listas alternativas de equipos a partir del plan. Se evalúan con proyectar (con recibo) o gastoAparatos (sin recibo).
export function alternativasEquipos(equipos, diasPeriodo, catalogo) {
  const consumos = equipos.map((e) => consumoEquipo(e, diasPeriodo)).sort((a, b) => b.kWh - a.kWh);
  const conHoras = consumos.filter((c) => ['potencia', 'medido_kwh_hora'].includes(c.metodo) && c.horasEfectivas > 0 && !c.error);
  const out = [{ id: 'plan', titulo: 'Tu plan', descripcion: 'Como lo ingresaste.', equipos }];
  if (!conHoras.length) return out;
  const aires = conHoras.filter((c) => c.categoria === 'aire');
  const objetivo = (aires.length ? aires : conHoras)[0];
  const eqObj = equipos.find((e) => e.id === objetivo.id);
  const recorte = aires.length ? 2 : 1;
  const nuevasHoras = Math.max(eqObj.horasPrevias ?? 0, eqObj.horasDia - recorte);
  if (nuevasHoras >= eqObj.horasDia) return out;
  const eqs = equipos.map((e) => (e.id === eqObj.id ? { ...e, horasDia: nuevasHoras } : e));
  const h = eqObj.horasDia - nuevasHoras;
  out.push({ id: 'menos_horas', titulo: `${eqObj.nombre}: ${h === 1 ? '1 hora' : `${h} horas`} menos al día`, descripcion: `${eqObj.horasDia} h → ${nuevasHoras} h al día.`, equipos: eqs });
  if (aires.length) {
    const ventUsuario = equipos.find((e) => e.categoria === 'ventilador' && e.metodo !== 'medido_kwh_dia' && e.potenciaW > 0 && e.origen !== 'referencia');
    const ref = referenciaEquipo(catalogo, 'ventilador', 'vent_pie');
    const potVent = ventUsuario?.potenciaW ?? ref?.potenciaW;
    if (potVent) {
      const vent = {
        id: 'opcion_ventilador', nombre: 'Ventilador en esas horas', categoria: 'ventilador', metodo: 'potencia', cantidad: 1,
        potenciaW: potVent, horasDia: h, dias: objetivo.dias,
        origen: ventUsuario ? 'usuario' : 'referencia',
        supuesto: ventUsuario ? null : `ventilador de ${potVent} W (${ref.etiqueta})`,
      };
      out.push({ id: 'ventilador', titulo: `Ventilador en lugar del aire ${h} horas al día`, descripcion: `Aire ${nuevasHoras} h y ventilador ${h} h al día.`, equipos: [...eqs, vent] });
    }
  }
  return out;
}

export function opcionesConsumo(input, catalogo) {
  return alternativasEquipos(input.equipos, input.diasProximo ?? 30, catalogo).map((o) => {
    const resultado = proyectar({ ...input, equipos: o.equipos });
    return { ...o, resultado, ilustrativo: resultado.ilustrativo };
  });
}

// ---------- Comparación de dos recibos ----------
// Cuatro partes en orden fijo: tarifa, días, consumo y otros cargos. Suman exactamente la diferencia.

export function compararRecibos({ pliegoA, pliegoB, cargos, anio = 2026, a, b, fose = 'con', conexion = 'aerea', tolerancia = 2 }) {
  const foseCalc = fose === 'no_se' ? 'con' : fose;
  const R = (pl, k) => calcularRecibo({ pliego: pl, cargos, kWh: k, fose: foseCalc, conexion, anio });
  const A = R(pliegoA, a.kWh);
  const A_conB = R(pliegoB, a.kWh);
  const kDias = Math.round((a.kWh / a.dias) * b.dias);
  const A_diasB = R(pliegoB, kDias);
  const B = R(pliegoB, b.kWh);
  if (![A, A_conB, A_diasB, B].every((x) => x.completo)) return { ok: false, motivo: 'Falta un dato tarifario para alguno de los consumos.' };
  const tarifa = r2(A_conB.total - A.total);
  const dias = r2(A_diasB.total - A_conB.total);
  const consumo = r2(B.total - A_diasB.total);
  const dU = lineasDelta(A_diasB, B);
  const umbral = r2(r2(dU.energia - r2(energiaProgresiva(pliegoB, B.kWh, foseCalc) - energiaProgresiva(pliegoB, A_diasB.kWh, foseCalc))) + dU.cargoFijo + dU.alumbrado);
  let otros = null;
  const avisos = [];
  if (typeof b.montoPagado === 'number') {
    otros = r2(b.montoPagado - B.total);
    if (Math.abs(otros) > tolerancia) avisos.push(`Tu recibo pagado difiere en S/ ${Math.abs(otros).toFixed(2)} del recalculado: puede haber deuda, intereses u otros cargos que la herramienta no calcula.`);
  }
  if (a.dias !== b.dias) avisos.push(`Los periodos tienen distinta duración (${a.dias} y ${b.dias} días).`);
  if (pliegoA.version !== pliegoB.version) avisos.push('Los recibos usan pliegos distintos.');
  if (a.lecturaEstimada || b.lecturaEstimada) avisos.push('Uno de los recibos tiene lectura estimada: la comparación puede no reflejar tu consumo real.');
  const diferencia = r2(B.total - A.total);
  return {
    ok: true,
    partes: { tarifa, dias, consumo, consumoPorUmbrales: umbral, otros },
    diferenciaRecalculada: diferencia,
    diferenciaTotal: otros === null ? diferencia : r2(diferencia + otros),
    cuadra: Math.abs(r2(tarifa + dias + consumo) - diferencia) < 0.005,
    reciboA: A,
    reciboB: B,
    avisos,
  };
}

// ---------- Resultado principal: gasto adicional de los aparatos ----------
// Sin recibo: el costo por kWh depende del tramo del hogar, que no se conoce. Se da un rango verificable:
//   mínimo = cada kWh adicional al precio del escalón en que cae, partiendo de 30 kWh (hogar con FOSE);
//   máximo = todo al precio del tramo alto (hogar sobre 140 kWh o excluido del FOSE).
// No incluye la pérdida del FOSE ni los saltos de alumbrado: para eso hace falta el recibo.
// Con recibo: se recalcula el recibo completo (R11) y se separan energía de los aparatos y cambios de tramo.

export function perdidaFOSE(pliego) {
  // Lo que sube el recibo, sin contar el kWh adicional, al pasar de 140 a 141 kWh.
  const e = pliego.energia;
  const energia = 30 * (e.precioAlto - e.precioTramo1) + 110 * (e.precioAlto - e.precioExceso);
  return r2(energia + (pliego.cargoFijo.mas140 - pliego.cargoFijo.hasta140));
}

export function gastoAparatos({ pliego, cargos, anio = 2026, diasPeriodo = 30, equipos = [], recibo = null, fose = 'con', conexion = 'aerea', flags = {} }) {
  const consumos = equipos.map((e) => consumoEquipo(e, diasPeriodo));
  const kWh = consumos.reduce((s, c) => s + c.kWh, 0);
  const errores = consumos.filter((c) => c.error).map((c) => ({ id: c.id, nombre: c.nombre, error: c.error }));
  const ilustrativo = consumos.some((c) => c.ilustrativo);
  const supuestos = consumos.filter((c) => c.ilustrativo && c.supuesto).map((c) => c.supuesto);
  const aporteKwh = aporteRural(cargos, anio);
  const avisosEquipos = consumos.flatMap((c) => c.avisos);

  if (recibo && Number.isInteger(recibo.kWh) && recibo.kWh >= 0) {
    const p = proyectar({ pliego, cargos, anio, recibo: { kWh: recibo.kWh, dias: recibo.dias || diasPeriodo }, diasProximo: diasPeriodo, fose, conexion, equipos, flags });
    const d = p.desglose;
    return {
      conRecibo: true,
      kWh,
      kWhRedondeado: p.kWhAdicional,
      gasto: d ? d.efectoAparatos : null,
      energiaAparatos: d ? d.costoEnergiaAparatos : null,
      cambiosTramo: d ? r2(d.cambioFOSE + d.cambioCargoFijo + d.cambioAlumbrado) : null,
      aporteRural: d ? d.cambioAporteRural : null,
      incluyeCambiosTramo: true,
      porEquipo: p.porEquipo,
      proyeccion: p,
      advertencias: p.advertencias,
      ilustrativo,
      supuestos,
      errores,
      avisos: [...avisosEquipos, ...p.avisos.filter((a) => typeof a !== 'string')].filter((v, i, a) => a.indexOf(v) === i),
    };
  }

  const e = pliego.energia;
  const excluido = fose === 'excluido';
  const minEnergia = excluido ? kWh * e.precioAlto : energiaProgresiva(pliego, 30 + kWh) - energiaProgresiva(pliego, 30);
  const maxEnergia = kWh * e.precioAlto;
  const ap = aporteKwh === null ? 0 : kWh * aporteKwh;
  const reparto = (total, c) => (kWh > 0 ? r2((total * c.kWh) / kWh) : 0);
  const porEquipo = consumos
    .map((c) => ({ ...c, kWh1: Math.round(c.kWh * 10) / 10, gastoMin: reparto(minEnergia + ap, c), gastoMax: reparto(maxEnergia + ap, c) }))
    .sort((a, b) => b.kWh - a.kWh);
  const advertencias = [];
  const perdida = perdidaFOSE(pliego);
  if (!excluido && kWh > 0) {
    advertencias.push({
      codigo: kWh > 140 ? 'B2' : 'B1',
      nivel: kWh > 140 ? 'alerta' : 'info',
      monto: perdida,
      texto: kWh > 140
        ? `Solo estos aparatos suman más de 140 kWh, así que tu recibo pasará de 140 kWh. Si antes estabas en 140 kWh o menos, pagarías además unos S/ ${perdida.toFixed(2)} por perder el descuento FOSE. Ingresa los kWh de tu recibo para calcularlo.`
        : `Esta cifra no incluye cambios de tramo. Si con estos aparatos tu recibo pasa de 140 kWh, pagarías además unos S/ ${perdida.toFixed(2)} por perder el descuento FOSE, y el alumbrado público puede subir. Ingresa los kWh de tu recibo para saberlo.`,
    });
  }
  return {
    conRecibo: false,
    kWh,
    gastoMin: r2(minEnergia + ap),
    gastoMax: r2(maxEnergia + ap),
    energiaMin: r2(minEnergia),
    energiaMax: r2(maxEnergia),
    aporteRural: r2(ap),
    precioKwhMin: excluido ? e.precioAlto : e.precioExceso,
    precioKwhMax: e.precioAlto,
    incluyeCambiosTramo: false,
    perdidaFOSE: perdida,
    porEquipo,
    advertencias,
    ilustrativo,
    supuestos,
    errores,
    avisos: avisosEquipos,
    nota: 'Rango según el tramo de tu hogar: el mínimo aplica si tu recibo sigue en 140 kWh o menos con descuento FOSE; el máximo, si consumes más de 140 kWh o no tienes FOSE. No considera hogares de 30 kWh o menos.',
  };
}

function aporteRural(cargos, anio) {
  const a = cargos.aporteRural;
  const uit = a.uit[String(anio)];
  return uit ? (a.fraccionUITporMWh * uit) / 1000 : null;
}
