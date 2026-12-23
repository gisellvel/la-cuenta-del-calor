// Conversión de capacidad de frío (BTU/h) a potencia eléctrica (W), con unidades explícitas (R15).
// La capacidad NO es consumo. Lo que se paga es la potencia eléctrica.
//
// Unidades aceptadas:
//   EER_W_W      EER en vatios de frío por vatio eléctrico (W/W). Valores típicos: 2 a 5.
//   EER_BTU_WH   EER en BTU por vatio-hora (Btu/Wh), estilo estadounidense. Valores típicos: 7 a 17.
//   COP_FRIO_W_W COP en modo frío (W/W). Numéricamente igual al EER en W/W.
// Rechazadas para este cálculo:
//   COP_CALOR    COP de calefacción: describe otro modo de operación.
//   SEER / CSPF  eficiencias estacionales: promedian una temporada y no dan la potencia a plena carga.

export const W_POR_BTUH = 0.29307107; // 1 BTU/h = 0.29307107 W de frío
export const BTUH_POR_W = 3.41214163; // 1 W = 3.412 BTU/h; también convierte EER Btu/Wh <-> W/W

export const UNIDADES_EFICIENCIA = {
  EER_W_W: { nombre: 'EER (W/W)', rangoTipico: [1.5, 6] },
  EER_BTU_WH: { nombre: 'EER (Btu/Wh)', rangoTipico: [5, 20] },
  COP_FRIO_W_W: { nombre: 'COP en frío (W/W)', rangoTipico: [1.5, 6] },
  COP_CALOR: { nombre: 'COP de calefacción', rechazada: 'El COP de calefacción describe el modo calor; no sirve para estimar el consumo en frío. Busca el EER o la potencia de enfriamiento en la etiqueta.' },
  SEER: { nombre: 'SEER', rechazada: 'El SEER es una eficiencia estacional (promedio de temporada); no da la potencia eléctrica. Busca el EER o la potencia en W.' },
  CSPF: { nombre: 'CSPF', rechazada: 'El CSPF es una eficiencia estacional; no da la potencia eléctrica. Busca el EER o la potencia en W.' },
};

export function eerEnWW(valor, unidad) {
  switch (unidad) {
    case 'EER_W_W':
    case 'COP_FRIO_W_W':
      return valor;
    case 'EER_BTU_WH':
      return valor / BTUH_POR_W;
    default:
      return null;
  }
}

export function potenciaDesdeCapacidad({ btuh, eficiencia, unidad }) {
  const def = UNIDADES_EFICIENCIA[unidad];
  if (!def) throw new Error(`Unidad de eficiencia desconocida: ${unidad}`);
  if (def.rechazada) return { ok: false, error: def.rechazada, potenciaW: null };
  if (!(btuh > 0) || !(eficiencia > 0)) return { ok: false, error: 'Faltan la capacidad en BTU/h y la eficiencia.', potenciaW: null };

  const avisos = [];
  const [lo, hi] = def.rangoTipico;
  if (eficiencia < lo || eficiencia > hi) {
    if (unidad !== 'EER_BTU_WH' && eficiencia >= 5 && eficiencia <= 20) {
      avisos.push(`Un valor de ${eficiencia} es raro en W/W y típico en Btu/Wh. Revisa la unidad de la etiqueta.`);
    } else if (unidad === 'EER_BTU_WH' && eficiencia >= 1.5 && eficiencia <= 6) {
      avisos.push(`Un valor de ${eficiencia} es raro en Btu/Wh y típico en W/W. Revisa la unidad de la etiqueta.`);
    } else {
      avisos.push(`La eficiencia ${eficiencia} está fuera del rango típico para ${def.nombre} (${lo} a ${hi}).`);
    }
  }
  if (unidad === 'COP_FRIO_W_W') avisos.push('Confirma que el COP de la etiqueta corresponde al modo frío.');

  const eer = eerEnWW(eficiencia, unidad);
  const frioW = btuh * W_POR_BTUH;
  const potenciaW = frioW / eer;
  return { ok: true, potenciaW, frioW, eerWW: eer, avisos, formula: `${btuh} BTU/h × ${W_POR_BTUH} ÷ ${eer.toFixed(3)} W/W` };
}
