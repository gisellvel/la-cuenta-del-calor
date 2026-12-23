// Interfaz editorial de la calculadora: tres momentos (aparatos, cantidades y horas, distribuidora)
// y el gasto adicional en soles como protagonista. Toda la aritmética vive en src/ (motor y escenarios, con pruebas).
import { gastoAparatos, referenciaAire, referenciaEquipo, diasEnPeriodo, sugerenciaLuces } from '../src/escenarios.js?v=202612231717';
import { elegirPliego } from '../src/motor.js';
import { potenciaDesdeCapacidad, UNIDADES_EFICIENCIA } from '../src/potencia.js?v=202612231717';
import { ICONOS, MOSAICOS, OTROS } from './iconos.js?v=202612231717';

{
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const soles = (n) => (n === null || n === undefined || Number.isNaN(n) ? '—' : `S/ ${n.toFixed(2)}`);
  const rango = (a, b) => (Math.abs(a - b) < 0.005 ? soles(a) : `${soles(a)} a ${soles(b)}`);
  const corto = (a, b) => montoHero(a, b).replace(/<[^>]+>/g, '').replace(' a ', '–');
  const kwh = (n) => `${(Math.round(n * 10) / 10).toFixed(1)} kWh`;
  const kwhEntero = (n) => `${Math.round(n)} kWh`;
  const num = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
  const horasTxt = (h) => (Number.isInteger(h) ? String(h) : h.toFixed(1));
  const fechaTxt = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'][m - 1]} ${y}`; };
  const hoyLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  let D = null;
  let S = null;
  let ultimo = null;
  let resultadoVisible = false;
  let editando = false;
  const CATEGORIAS = [
    { id: 'ventilador', nombre: 'Ventiladores', icono: 'vent_pie', grupo: 'Ventiladores' },
    { id: 'aire', nombre: 'Aire acondicionado', icono: 'split', grupo: 'Aire acondicionado' },
    { id: 'luces', nombre: 'Luces navideñas', icono: 'luces_led', grupo: 'Luces navideñas' },
  ];

  const estadoInicial = () => ({
    v: 2, empresa: '', periodo: { inicio: hoyLocal(), dias: 30 }, equipos: [], uid: 1,
    recibo: { kWh: '', dias: '', fose: 'no_se', conexion: 'aerea' }, abiertas: [],
  });

  async function cargarDatos() {
    const base = new URL('../data/', import.meta.url);
    const j = (p) => fetch(new URL(p, base)).then((r) => { if (!r.ok) throw new Error(`No se pudo cargar ${p}`); return r.json(); });
    const idx = await j('indice.json');
    const [pliegos, cargos, fose, equipos, distritos, config] = await Promise.all([Promise.all(idx.pliegos.map(j)), j(idx.cargos), j(idx.fose), j(idx.equipos), j(idx.distritos), j(idx.config)]);
    return { pliegos, cargos, fose, equipos, distritos, config };
  }

  const cat = (id) => D.equipos.categorias.find((c) => c.id === id);
  const tipoDe = (c, t) => cat(c).tipos.find((x) => x.id === t) ?? cat(c).tipos[0];
  const mosaicoDe = (id) => MOSAICOS.flatMap((g) => g.items).find((m) => m.id === id);
  const iconoDe = (e) => ICONOS[e.mosaico] ?? ICONOS[e.tipo] ?? ICONOS.otros;
  const nombreBase = (e) => {
    const m = mosaicoDe(e.mosaico);
    if (e.categoria === 'aire') return `Aire ${m.nombre.toLowerCase()}`;
    if (e.categoria === 'ventilador') return e.tipo === 'foco_ventilador' ? 'Foco ventilador' : `Ventilador ${m.nombre.toLowerCase()}`;
    if (e.categoria === 'luces') return `Luces: ${m.nombre.toLowerCase()}`;
    return tipoDe('otros', e.tipo).nombre;
  };
  // Si hay dos tarjetas del mismo tipo (por ejemplo, dos ventiladores de pie de distinta potencia), se numeran.
  const nombreDe = (e) => {
    const iguales = S.equipos.filter((x) => x.mosaico === e.mosaico);
    return iguales.length > 1 ? `${nombreBase(e)} ${iguales.indexOf(e) + 1}` : nombreBase(e);
  };

  // Formas de ingresar el consumo. Los aparatos sin ficha peruana solo admiten datos del usuario (decisión 6).
  function entradasDe(e) {
    if (e.categoria === 'luces') return [['potencia', 'Potencia del empaque (W)']];
    if (e.categoria === 'aire') {
      const l = [['potencia', 'Potencia de la etiqueta (W)'], ['medido', 'Consumo medido (kWh por hora)'], ['btu', 'BTU/h y eficiencia de la etiqueta']];
      return referenciaAire(D.equipos, e.tipo, e.capacidad).ok ? [['referencia', 'Referencia de fichas reales'], ...l] : l;
    }
    if (e.categoria === 'otros') {
      const t = tipoDe('otros', e.tipo);
      if (t.metodos?.includes('etiqueta_kwh_anio')) return [['etiqueta', 'kWh al año de la etiqueta']];
      if (t.requierePotenciaManual) return [['potencia', 'Potencia de la etiqueta (W)']];
      return [['referencia', `Referencia de Osinergmin (${t.referencia.potenciaW} W)`], ['potencia', 'Potencia de la etiqueta (W)']];
    }
    if (tipoDe('ventilador', e.tipo).requierePotenciaManual) return [['potencia', 'Potencia de la caja (W)'], ['medido', 'Consumo medido (kWh por hora)']];
    return [['referencia', 'Referencia de Osinergmin (50 W)'], ['potencia', 'Potencia de la etiqueta (W)'], ['medido', 'Consumo medido (kWh por hora)']];
  }

  function nuevoEquipo(mosaico, categoria, tipo) {
    const e = {
      uid: S.uid++, mosaico, categoria, tipo, cantidad: 1,
      horasDia: { ventilador: 8, aire: 6, luces: 6, otros: 1 }[categoria], horasPrevias: '',
      distintas: false, horasUnidad: [], potenciaW: '', entrada: 'potencia', kWhPorHora: '', capacidad: 12000, btuh: 12000, efic: '', unidad: 'EER_W_W', kWhAnio: '', diasManual: '',
    };
    e.entrada = entradasDe(e)[0][0];
    if (categoria === 'luces') { const s = sugerenciaLuces(S.periodo.inicio, D.config.lucesSugerencia); e.lucesDesde = s.desde; e.lucesHasta = s.hasta; }
    return e;
  }

  // Rangos plausibles por categoría. Fuera de rango el aparato no se suma y se pide revisar el dato.
  const RANGO_W = { ventilador: [5, 300], aire: [100, 6000], luces: [1, 1500], otros: [1, 6000] };
  function validar(e, campo, valor) {
    if (valor === null) return null;
    if (campo === 'potenciaW') {
      const [lo, hi] = RANGO_W[e.categoria];
      if (valor <= 0) return { texto: 'La potencia debe ser mayor que 0.' };
      if (valor < lo || (e.categoria === 'aire' && valor < 100)) {
        const w = Math.round(valor * 1000);
        return w >= lo && w <= hi ? { texto: `¿Son ${valor} kW? Eso equivale a ${w.toLocaleString('en-US')} W.`, sugerenciaW: w } : { texto: `${valor} W es muy poco para este aparato. Revisa la etiqueta.` };
      }
      if (valor > hi) return { texto: `${valor.toLocaleString('en-US')} W es demasiado para este aparato. Revisa la etiqueta (1 kW = 1,000 W).` };
    }
    if (campo === 'kWhPorHora' && (valor <= 0 || valor > 6)) return { texto: 'Un consumo medido razonable está entre 0.01 y 6 kWh por hora. Revisa el dato.' };
    if (campo === 'kWhAnio' && (valor <= 0 || valor > 5000)) return { texto: 'Revisa los kWh al año de la etiqueta.' };
    return null;
  }

  const porUnidad = (e) => e.distintas && e.cantidad > 1 && e.entrada !== 'etiqueta';
  function unidadesHoras(e) {
    const hs = (e.horasUnidad ?? []).slice(0, e.cantidad).map((h) => (Number.isFinite(Number(h)) && h !== '' ? Number(h) : e.horasDia));
    while (hs.length < e.cantidad) hs.push(e.horasDia);
    return hs;
  }

  function aMotor(e) {
    const nombre = nombreDe(e) + (e.categoria === 'aire' ? ` (${e.capacidad.toLocaleString('en-US')} BTU/h)` : '');
    const entre = (v, lo, hi) => (v === null ? null : Math.min(hi, Math.max(lo, v)));
    const eq = { id: String(e.uid), nombre, categoria: e.categoria, cantidad: entre(Math.round(e.cantidad), 1, 50), horasDia: entre(e.horasDia, 0, 24), horasPrevias: entre(num(e.horasPrevias), 0, 24) ?? 0, metodo: 'potencia' };
    const info = { nombre };
    if (porUnidad(e)) {
      // Horas distintas: la suma de las horas nuevas de cada unidad, expresada como promedio por unidad.
      const prev = eq.horasPrevias;
      const nuevas = unidadesHoras(e).map((h) => Math.max(0, Math.min(24, h) - prev));
      eq.horasDia = prev + nuevas.reduce((a, b) => a + b, 0) / nuevas.length;
    }
    if (e.categoria === 'luces') {
      info.diasSugeridos = diasEnPeriodo(S.periodo.inicio, S.periodo.dias, e.lucesDesde, e.lucesHasta);
      eq.dias = entre(num(e.diasManual), 0, S.periodo.dias) ?? info.diasSugeridos;
    } else eq.dias = entre(num(e.diasManual), 0, S.periodo.dias) ?? S.periodo.dias;
    const entrada = entradasDe(e).some(([k]) => k === e.entrada) ? e.entrada : entradasDe(e)[0][0];
    info.entrada = entrada;
    switch (entrada) {
      case 'potencia': info.invalida = validar(e, 'potenciaW', num(e.potenciaW)); eq.potenciaW = info.invalida ? null : num(e.potenciaW); break;
      case 'medido': eq.metodo = 'medido_kwh_hora'; info.invalida = validar(e, 'kWhPorHora', num(e.kWhPorHora)); eq.kWhPorHora = info.invalida ? null : num(e.kWhPorHora); break;
      case 'etiqueta': eq.metodo = 'etiqueta_kwh_anio'; info.invalida = validar(e, 'kWhAnio', num(e.kWhAnio)); eq.kWhAnio = info.invalida ? null : num(e.kWhAnio); break;
      case 'btu':
        if (num(e.btuh) && num(e.efic)) {
          const r = potenciaDesdeCapacidad({ btuh: num(e.btuh), eficiencia: num(e.efic), unidad: e.unidad });
          info.conv = r;
          eq.potenciaW = r.ok ? r.potenciaW : null;
        }
        break;
      case 'referencia':
        if (e.categoria === 'aire') {
          const r = referenciaAire(D.equipos, e.tipo, e.capacidad);
          info.ref = r;
          if (r.ok) {
            Object.assign(eq, { potenciaW: r.maxW, potenciaMinW: r.minW, potenciaMaxW: r.maxW, origen: 'referencia' });
            eq.supuesto = r.minW === r.maxW ? `${nombre}: hasta ${r.maxW.toLocaleString('en-US')} W (${r.modelos[0].nombre})` : `${nombre}: entre ${r.minW.toLocaleString('en-US')} y ${r.maxW.toLocaleString('en-US')} W (fichas reales)`;
          }
        } else {
          const r = referenciaEquipo(D.equipos, e.categoria, e.tipo);
          info.ref = r;
          if (r) Object.assign(eq, { potenciaW: r.potenciaW, origen: 'referencia', supuesto: `${nombre} de ${r.potenciaW} W (${r.etiqueta})` });
        }
        break;
    }
    return { eq, info };
  }

  function anioUIT(fecha) {
    const y = fecha.slice(0, 4);
    const uits = Object.keys(D.cargos.aporteRural.uit).sort();
    return uits.includes(y) ? { anio: Number(y), aviso: null } : { anio: Number(uits[uits.length - 1]), aviso: `La UIT ${y} aún no está cargada: el aporte rural usa la UIT ${uits[uits.length - 1]}.` };
  }

  // ---------- Cálculo ----------
  function evaluarCon(empresa) {
    const conv = S.equipos.map(aMotor);
    const sel = elegirPliego(D.pliegos, empresa, S.periodo.inicio);
    const uit = anioUIT(S.periodo.inicio);
    const base = { pliego: sel.pliego, cargos: D.cargos, anio: uit.anio, fose: S.recibo.fose, conexion: S.recibo.conexion, flags: D.config.flags };
    const eqMax = conv.map((c) => c.eq);
    const eqMin = conv.map((c) => ({ ...c.eq, potenciaW: c.eq.potenciaMinW ?? c.eq.potenciaW }));
    const hayRango = conv.some((c) => c.eq.potenciaMinW !== undefined && c.eq.potenciaMinW !== c.eq.potenciaMaxW);
    const k = num(S.recibo.kWh);
    const out = { estado: 'ok', conv, pliego: sel.pliego, avisosGen: [sel.aviso, uit.aviso].filter(Boolean), hayRango, empresa };
    const dp = { ...base, diasPeriodo: S.periodo.dias };
    if (k !== null && Number.isInteger(k) && k >= 0) {
      const recibo = { kWh: k, dias: num(S.recibo.dias) || S.periodo.dias };
      out.modo = 'con_recibo';
      out.g = gastoAparatos({ ...dp, equipos: eqMax, recibo });
      out.gMin = hayRango ? gastoAparatos({ ...dp, equipos: eqMin, recibo }) : out.g;
      out.valorMin = out.gMin.gasto; out.valorMax = out.g.gasto;
    } else {
      out.modo = 'sin_recibo';
      out.g = gastoAparatos({ ...dp, equipos: eqMax });
      out.gMin = hayRango ? gastoAparatos({ ...dp, equipos: eqMin }) : out.g;
      out.valorMin = out.gMin.gastoMin; out.valorMax = out.g.gastoMax;
    }
    out.kWh = out.g.kWh;
    out.kWhMin = out.gMin?.kWh ?? out.g.kWh;
    return out;
  }

  function evaluar() {
    if (!S.equipos.length) return { estado: 'sin_equipos' };
    if (!S.empresa) {
      // Sin distribuidora: rango provisional entre ambas empresas, para dar un orden de magnitud.
      const a = evaluarCon('luz-del-sur');
      const b = evaluarCon('pluz');
      const vals = [a.valorMin, a.valorMax, b.valorMin, b.valorMax].filter((v) => typeof v === 'number');
      return { ...a, estado: 'sin_empresa', provisional: vals.length ? { min: Math.min(...vals), max: Math.max(...vals) } : null };
    }
    return evaluarCon(S.empresa);
  }


  // ---------- Momento 1: mosaicos ----------
  // Divulgación progresiva: categoría → subtipos ilustrados → controles de lo elegido, en el mismo panel.
  function renderMosaicos() {
    const activo = (id) => S.equipos.some((e) => e.mosaico === id);
    const cuenta = (c) => S.equipos.filter((e) => e.categoria === c).length;
    $('categorias').innerHTML = CATEGORIAS.map((c) => `<button type="button" class="cat" data-categoria="${c.id}" aria-expanded="${S.abiertas.includes(c.id)}" aria-controls="panel-${c.id}">${ICONOS[c.icono]}<span>${esc(c.nombre)}</span>${cuenta(c.id) ? `<span class="cuenta" aria-label="${cuenta(c.id)} elegidos">${cuenta(c.id)}</span>` : ''}</button>`).join('');
    $('paneles').innerHTML = CATEGORIAS.filter((c) => S.abiertas.includes(c.id)).map((c) => {
      const g = MOSAICOS.find((x) => x.grupo === c.grupo);
      return `<div class="panel-cat" id="panel-${c.id}"><p class="titulo">${esc(c.nombre)}: ¿cuáles tienes?</p><div class="mosaico">${g.items.map((m) => `
        <button type="button" class="tile" data-mosaico="${m.id}" aria-pressed="${activo(m.id)}">${ICONOS[m.id]}<span>${esc(m.nombre)}</span></button>`).join('')}</div><div class="tarjetas" id="tarjetas-${c.id}"></div></div>`;
    }).join('');
    $('otros').innerHTML = OTROS.map(([t, n]) => `<button type="button" class="chip" data-otro="${t}" aria-pressed="${activo(`otro:${t}`)}">${esc(n)}</button>`).join('');
    renderTarjetas();
  }

  // ---------- Momento 2: tarjetas ----------
  function bloquePotencia(e) {
    const info = aMotor(e).info;
    const ayuda = { aire: 'Está en la etiqueta, en W o kW. No uses los BTU/h: eso es frío, no consumo.', luces: 'Viene en el empaque, en W.', ventilador: 'Viene en la caja o en la etiqueta del motor, en W.', otros: 'Viene en la etiqueta, en W.' }[e.categoria];
    const otraRef = entradasDe(e).some(([k]) => k === 'referencia');
    const valid = '<p class="nota" data-out="validacion" aria-live="polite"></p>';
    switch (info.entrada) {
      case 'referencia':
        if (e.categoria === 'aire') {
          return info.ref?.ok
            ? `<div class="ref"><span>Potencia de referencia: <b>${info.ref.minW === info.ref.maxW ? `hasta ${info.ref.maxW.toLocaleString('en-US')} W` : `${info.ref.minW.toLocaleString('en-US')} a ${info.ref.maxW.toLocaleString('en-US')} W`}</b></span><button type="button" class="texto" data-accion="usar-mia">Poner la de mi equipo</button></div><p class="nota ilus-nota">${esc(info.ref.nota)}</p>`
            : `<p class="falta">${esc(info.ref?.motivo ?? '')}</p>`;
        }
        return `<div class="ref"><span>Potencia: <b>${info.ref.potenciaW} W</b> · referencia genérica de Osinergmin</span><button type="button" class="texto" data-accion="usar-mia">Poner la de mi equipo</button></div>`;
      case 'potencia':
        return `<label class="linea-campo">Potencia en vatios (W)<input type="number" id="eq${e.uid}-w" data-k="potenciaW" min="0" step="any" inputmode="decimal" placeholder="Ej. ${e.categoria === 'aire' ? '1085' : e.categoria === 'luces' ? '24' : '45'}" value="${esc(e.potenciaW)}"></label>
          <p class="nota">${esc(ayuda)}${otraRef ? ' <button type="button" class="texto" data-accion="usar-ref">Usar la referencia</button>' : ''}${e.categoria === 'aire' ? ' ¿No la encuentras? Abre “Más ajustes”.' : ''}</p>${valid}`;
      case 'medido':
        return `<label class="campo">kWh por hora de uso<input type="number" id="eq${e.uid}-kwhh" data-k="kWhPorHora" min="0" step="0.01" inputmode="decimal" value="${esc(e.kWhPorHora)}"></label><p class="nota">Medido con un medidor de enchufe.</p>${valid}`;
      case 'etiqueta':
        return `<label class="campo">kWh al año de la etiqueta<input type="number" id="eq${e.uid}-kwha" data-k="kWhAnio" min="0" step="1" inputmode="numeric" value="${esc(e.kWhAnio)}"></label><p class="nota">${esc(tipoDe('otros', e.tipo).motivo ?? '')}</p>${valid}`;
      case 'btu': {
        const unidades = Object.entries(UNIDADES_EFICIENCIA).map(([k, u]) => `<option value="${k}"${k === e.unidad ? ' selected' : ''}>${esc(u.nombre)}</option>`).join('');
        return `<div class="fila2"><label class="campo">BTU/h<input type="number" id="eq${e.uid}-btu" data-k="btuh" min="0" step="100" inputmode="numeric" value="${esc(e.btuh)}"></label>
          <label class="campo">Eficiencia<input type="number" id="eq${e.uid}-ef" data-k="efic" min="0" step="0.01" inputmode="decimal" value="${esc(e.efic)}"></label></div>
          <label class="campo">Unidad de la eficiencia<select id="eq${e.uid}-uni" data-k="unidad">${unidades}</select></label>
          <p class="nota" data-out="conv">EER en W/W suele ir de 2 a 5; en Btu/Wh, de 7 a 17.</p>`;
      }
    }
    return '';
  }

  function tarjeta(e) {
    const m = mosaicoDe(e.mosaico);
    const ents = entradasDe(e);
    const id = (k) => `eq${e.uid}-${k}`;
    const variantes = m?.variantes ? `<div class="variantes" role="group" aria-label="Tipo">${m.variantes.map(([t, n]) => `<button type="button" class="chip" data-variante="${t}" aria-pressed="${t === e.tipo}">${esc(n)}</button>`).join('')}</div>` : '';
    const capacidades = e.categoria === 'aire' ? `<div class="variantes" role="group" aria-label="Capacidad en BTU/h">${cat('aire').capacidadesBTUh.map((b) => `<button type="button" class="chip" data-capacidad="${b}" aria-pressed="${b === e.capacidad}">${(b / 1000).toLocaleString('en-US')}k BTU/h</button>`).join('')}</div>` : '';
    const unidades = porUnidad(e) ? `<div class="unidades" role="group" aria-label="Horas al día de cada unidad">${unidadesHoras(e).map((h, i) => `<label class="campo">Unidad ${i + 1}<input type="number" id="${id(`u${i}`)}" data-k="horaUnidad" data-i="${i}" min="0" max="24" step="0.5" inputmode="decimal" value="${h}"></label>`).join('')}</div>` : '';
    const distintas = e.cantidad > 1 && e.entrada !== 'etiqueta' ? `<label class="distintas"><input type="checkbox" id="${id('dist')}" data-k="distintas"${e.distintas ? ' checked' : ''}> Usan distintas horas al día</label>` : '';
    const separar = e.cantidad > 1 ? `<button type="button" class="texto separar" data-accion="separar">¿Tienen distinta potencia? Pon cada uno por separado</button>` : '';
    const horas = e.entrada === 'etiqueta' || porUnidad(e) ? '' : `<div class="control"><span class="et" id="${id('hl')}">Horas/día</span><div class="paso-num"><button type="button" data-accion="menos-h" aria-label="Media hora menos">−</button><output data-out="horas">${horasTxt(e.horasDia)}</output><button type="button" data-accion="mas-h" aria-label="Media hora más">+</button></div></div>`;
    const rango = e.entrada === 'etiqueta' || porUnidad(e) ? '' : `<input type="range" id="${id('h')}" data-k="horasDia" min="0" max="24" step="0.5" value="${e.horasDia}" aria-labelledby="${id('hl')}">`;
    const luces = e.categoria === 'luces' ? `<p class="nota" data-out="luces"></p>` : '';
    const metodo = ents.length > 1 ? `<label class="campo">Cómo conoces su consumo<select id="${id('ent')}" data-k="entrada">${ents.map(([k, t]) => `<option value="${k}"${k === e.entrada ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : '';
    const fechas = e.categoria === 'luces' ? `<div class="fila2"><label class="campo">Desde<input type="date" id="${id('ld')}" data-k="lucesDesde" value="${esc(e.lucesDesde)}"></label><label class="campo">Hasta<input type="date" id="${id('lh')}" data-k="lucesHasta" value="${esc(e.lucesHasta)}"></label></div>` : '';
    return `<article class="tarjeta" data-uid="${e.uid}" aria-label="${esc(nombreDe(e))}">
      <div class="cab"><div class="ilus">${iconoDe(e)}</div><div><h3>${esc(nombreDe(e))}</h3><div class="acciones-tarjeta"><button type="button" class="quitar" data-accion="quitar">Quitar</button><button type="button" class="quitar" data-accion="duplicar">+ Otro de distinta potencia</button></div></div><div class="costo" data-out="costo"></div></div>
      ${variantes}${capacidades}
      <div class="controles">
        <div class="control"><span class="et">Cantidad</span><div class="paso-num"><button type="button" data-accion="menos-cant" aria-label="Uno menos">−</button><output data-out="cant">${e.cantidad}</output><button type="button" data-accion="mas-cant" aria-label="Uno más">+</button></div></div>
        ${horas}
      </div>
      ${rango}${distintas}${unidades}${separar}
      <div class="potencia">${bloquePotencia(e)}${luces}</div>
      <details class="ajustes"><summary>Más ajustes</summary>
        ${metodo}${fechas}
        <div class="fila2"><label class="campo">Días que lo usarás (de ${S.periodo.dias})<input type="number" id="${id('dias')}" data-k="diasManual" min="0" max="62" inputmode="numeric" placeholder="${e.categoria === 'luces' ? 'según fechas' : S.periodo.dias}" value="${esc(e.diasManual)}"></label>
        ${e.entrada === 'etiqueta' ? '' : `<label class="campo">Horas que ya usabas<input type="number" id="${id('hp')}" data-k="horasPrevias" min="0" max="24" step="0.5" inputmode="decimal" placeholder="0" value="${esc(e.horasPrevias)}"></label>`}</div>
        <p class="nota">Si ya lo usabas antes, solo contamos las horas nuevas.</p>
      </details>
    </article>`;
  }

  function renderTarjetas() {
    for (const c of [...CATEGORIAS.map((x) => x.id), 'otros']) {
      const cont = $(`tarjetas-${c}`);
      if (cont) cont.innerHTML = S.equipos.filter((e) => e.categoria === c).map(tarjeta).join('');
    }
  }

  function salidasTarjetas(r) {
    for (const e of S.equipos) {
      const el = document.querySelector(`.tarjeta[data-uid="${e.uid}"]`);
      if (!el) continue;
      const o = (k) => el.querySelector(`[data-out="${k}"]`);
      const { info } = aMotor(e);
      if (o('horas')) o('horas').textContent = horasTxt(e.horasDia);
      o('cant').textContent = e.cantidad;
      const rng = el.querySelector('input[type=range]');
      if (rng && Number(rng.value) !== e.horasDia) rng.value = e.horasDia;
      if (o('luces')) {
        const d = num(e.diasManual) ?? info.diasSugeridos;
        o('luces').textContent = num(e.diasManual) !== null ? `Encendidas ${d} ${d === 1 ? 'día' : 'días'}.` : `Encendidas ${d} ${d === 1 ? 'día' : 'días'}: los de diciembre que quedan en los próximos ${S.periodo.dias} días. Puedes cambiarlo en “Más ajustes”.`;
      }
      const val = el.querySelector('[data-out="validacion"]');
      if (val) val.innerHTML = info.invalida ? `<span class="falta">${esc(info.invalida.texto)}</span>${info.invalida.sugerenciaW ? ` <button type="button" class="texto" data-accion="usar-kw" data-w="${info.invalida.sugerenciaW}">Usar ${info.invalida.sugerenciaW.toLocaleString('en-US')} W</button>` : ''}` : '';
      if (o('conv') && info.conv) o('conv').innerHTML = info.conv.ok ? `Consume <b>${Math.round(info.conv.potenciaW).toLocaleString('en-US')} W</b> (${esc(info.conv.formula)}).${info.conv.avisos.map((a) => ` ${esc(a)}`).join('')}` : `<span class="falta">${esc(info.conv.error)}</span>`;
      const fila = r?.g?.porEquipo?.find((p) => p.id === String(e.uid));
      const filaMin = r?.gMin?.porEquipo?.find((p) => p.id === String(e.uid));
      let costo = '';
      if (!fila) costo = '';
      else if (fila.error) costo = '<span class="falta">Falta un dato</span>';
      else if (r.estado === 'sin_empresa') costo = `${kwh(fila.kWh)}<small>elige distribuidora</small>`;
      else if (r.modo === 'con_recibo') costo = r.g.proyeccion.desglose ? `${montoHero(fila.costoEnergia, fila.costoEnergia)}<small>${kwh(fila.kWh)} · energía</small>` : `Sin estimación<small>${kwh(fila.kWh)}</small>`;
      else costo = `${corto(filaMin?.gastoMin ?? fila.gastoMin, fila.gastoMax)}<small>${kwh(fila.kWh)}</small>`;
      o('costo').innerHTML = costo;
    }
  }

  // ---------- Resultado ----------
  function escala(antes, despues) {
    const max = Math.max(200, Math.ceil((despues * 1.15) / 50) * 50);
    const pct = (k) => Math.min(100, (k / max) * 100);
    const marcas = [30, 100, 140, 150, 300, 500].filter((m) => m < max);
    return `<div class="escala" role="img" aria-label="Tu consumo pasa de ${antes} a ${despues} kWh en el periodo.">
      <div class="eje"></div><div class="relleno" style="left:${pct(antes).toFixed(1)}%;width:${(pct(despues) - pct(antes)).toFixed(1)}%"></div>
      ${marcas.map((m) => `<div class="marca" style="left:${pct(m).toFixed(1)}%"><span>${m}</span></div>`).join('')}
      <div class="pos" style="left:${pct(antes).toFixed(1)}%">${antes}</div><div class="pos" style="left:${pct(despues).toFixed(1)}%">${antes === despues ? '' : despues}</div></div>`;
  }

  // Soles enteros, sin precisión artificial. Un rango se redondea hacia afuera para no estrecharlo.
  function montoHero(min, max) {
    if (max < 1) return 'menos de S/ 1';
    if (Math.abs(min - max) < 0.005) return `S/ ${Math.round(min).toLocaleString('en-US')}`;
    const a = Math.max(0, Math.floor(min));
    const b = Math.ceil(max);
    if (a === 0 && b <= 1) return 'menos de S/ 1';
    return a === b ? `S/ ${a.toLocaleString('en-US')}` : `S/ ${a.toLocaleString('en-US')}<span class="hasta"> a </span>${b.toLocaleString('en-US')}`;
  }

  function filas(r) {
    const g = r.modo === 'con_recibo' ? r.g.proyeccion : r.g;
    const max = Math.max(...g.porEquipo.filter((p) => !p.error).map((p) => p.kWh), 0.0001);
    return `<ul class="filas">${g.porEquipo.map((p) => {
      const e = S.equipos.find((x) => String(x.uid) === p.id);
      if (!e) return '';
      const pm = r.gMin?.porEquipo?.find((x) => x.id === p.id);
      const monto = p.error ? `<button type="button" class="texto" data-accion-global="completar" data-uid-completar="${e.uid}">Completar</button>` : r.estado === 'sin_empresa' ? kwh(p.kWh) : r.modo === 'con_recibo' ? (r.g.proyeccion.desglose ? montoHero(p.costoEnergia, p.costoEnergia) : 'Sin estimación') : corto(pm?.gastoMin ?? p.gastoMin, p.gastoMax);
      const detalle = `${e.cantidad > 1 ? `${e.cantidad} × ` : ''}${e.entrada === 'etiqueta' ? 'según etiqueta' : porUnidad(e) ? 'horas distintas' : `${horasTxt(e.horasDia)} h al día`} · ${p.dias} días`;
      return `<li data-uid="${e.uid}"><div class="mini">${iconoDe(e)}</div>
        <div class="nom">${esc(nombreDe(e))}<small>${esc(detalle)}${p.ilustrativo ? ' · referencia' : ''}</small><div class="barra-mini"><i style="width:${((p.kWh / max) * 100).toFixed(1)}%"></i></div></div>
        <div class="der"><b>${monto}</b>${e.entrada === 'etiqueta' || porUnidad(e) ? '' : `<span class="mini-h"><button type="button" data-accion="menos-h" aria-label="Media hora menos de ${esc(nombreDe(e))}">−</button><span>${horasTxt(e.horasDia)} h</span><button type="button" data-accion="mas-h" aria-label="Media hora más de ${esc(nombreDe(e))}">+</button></span>`}</div></li>`;
    }).join('')}</ul>`;
  }

  function renderResultado(r) {
    const cifra = $('cifra');
    const desg = $('desglose');
    const barra = $('barra-texto');
    const periodoTxt = S.periodo.dias === 30 ? 'al mes' : `en ${S.periodo.dias} días`;
    const sec = $('resultado');
    const estado = (lleno) => { sec.classList.toggle('lleno', lleno); sec.classList.toggle('vacio', !lleno); $('sumar-otro').hidden = !lleno; };
    if (r.estado === 'sin_equipos') {
      estado(false);
      cifra.innerHTML = 'Elige un aparato y aquí verás cuánto suma a tu recibo de luz.';
      desg.innerHTML = ''; barra.textContent = ''; return;
    }
    const g = r.g;
    const faltan = g.errores.length;
    const completos = S.equipos.length - faltan;
    const pendientesTxt = faltan === 1 ? `Falta o hay que revisar la potencia de 1 aparato (${esc(g.errores[0].nombre)})` : `Falta o hay que revisar la potencia de ${faltan} aparatos`;
    const botonCompletar = '<button type="button" class="texto" data-accion-global="completar">Completar</button>';
    const faltanTxt = faltan ? `<p class="aviso parcial">${pendientesTxt}: este monto solo incluye ${completos === 1 ? 'el aparato completo' : `los ${completos} aparatos completos`}. ${botonCompletar}</p>` : '';
    const parcial = faltan > 0;
    if (!(r.kWh > 0)) {
      estado(false);
      cifra.innerHTML = `Completa la potencia de tus aparatos para ver el gasto. ${faltan ? `${pendientesTxt}. ${botonCompletar}` : ''}`;
      desg.innerHTML = ''; barra.textContent = faltan ? `Faltan datos de ${faltan} ${faltan === 1 ? 'aparato' : 'aparatos'}` : 'Completa los datos'; return;
    }
    if (r.estado === 'sin_empresa') {
      estado(true);
      cifra.innerHTML = `<p class="pre">${parcial ? 'Cálculo parcial: tus aparatos completos sumarían' : 'Tus aparatos sumarían'}</p><p class="monto medio">${kwhEntero(r.kWh)}</p>
        <p class="post">${r.provisional ? `Unos ${montoHero(r.provisional.min, r.provisional.max).replace(/<[^>]+>/g, '')} ${periodoTxt}, según tu empresa.` : ''} Elige tu empresa arriba.</p>${faltanTxt}`;
      desg.innerHTML = filas(r);
      barra.textContent = `${parcial ? 'Parcial: ' : ''}${r.provisional ? montoHero(r.provisional.min, r.provisional.max).replace(/<[^>]+>/g, '') : kwhEntero(r.kWh)} · elige tu empresa`;
      return;
    }
    const pastillas = parcial ? [`<span class="pastilla parcial">Cálculo parcial · ${faltan} ${faltan === 1 ? 'pendiente' : 'pendientes'}</span>`, '<span class="pastilla">Estimación en validación</span>'] : ['<span class="pastilla">Estimación en validación</span>'];
    if (r.modo === 'con_recibo') pastillas.push('<span class="pastilla">Con tu recibo</span>');
    if (g.ilustrativo) pastillas.push('<span class="pastilla">Usa potencias de referencia</span>');
    let avisos = '';
    let extra = '';
    if (r.modo === 'sin_recibo') {
      const b = g.advertencias.find((a) => a.codigo === 'B1' || a.codigo === 'B2');
      if (b) avisos = b.codigo === 'B2'
        ? `<p class="aviso">Solo estos aparatos pasan los 140 kWh. Si antes estabas por debajo, sumarías unos ${soles(b.monto)} por perder el descuento FOSE.</p>`
        : `<p class="aviso suave">Si con esto tu recibo pasa de 140 kWh, sumarías unos ${soles(b.monto)} por perder el descuento FOSE.</p>`;
    } else if (r.modo === 'con_recibo') {
      const p = g.proyeccion;
      const d = p.desglose;
      if (!d) {
        avisos = '<p class="aviso">Para este consumo falta un dato tarifario oficial (alumbrado de Luz del Sur sobre 500 kWh): no mostramos una cifra.</p>';
      } else {
        const tramo = Math.round((d.cambioFOSE + d.cambioCargoFijo) * 100) / 100;
        extra = `<table class="desglose-tabla"><tbody>
          <tr><td>Energía de tus aparatos</td><td>${soles(d.costoEnergiaAparatos)}</td></tr>
          ${Math.abs(tramo) > 0.004 ? `<tr><td>Por pasar de 140 kWh (FOSE y cargo fijo)</td><td>${soles(tramo)}</td></tr>` : ''}
          ${d.cambioAlumbrado ? `<tr><td>Alumbrado público</td><td>${soles(d.cambioAlumbrado)}</td></tr>` : ''}
          <tr><td>Aporte rural (estimado)</td><td>${soles(d.cambioAporteRural)}</td></tr>
          <tr><td><b>Gasto adicional</b></td><td>${soles(d.efectoAparatos)}</td></tr></tbody></table>${escala(p.sinAparatos.kWh, p.proximo.kWh)}`;
        if (p.advertencias.some((a) => a.codigo === 'A1')) avisos += '<p class="aviso">Pasas de 140 kWh: pierdes el descuento FOSE en todo tu consumo.</p>';
        const a2 = p.advertencias.find((a) => a.codigo === 'A2');
        if (a2) avisos += `<p class="aviso suave">Estás a ${141 - p.proximo.kWh} kWh de pasar los 140 kWh. Ese kWh costaría ${soles(a2.monto)}.</p>`;
        const a6 = p.advertencias.find((a) => a.codigo === 'A6');
        if (a6) avisos += `<p class="aviso suave">${esc(a6.texto)}</p>`;
        if (p.sinFOSE?.desglose) avisos += `<p class="aviso suave">Si tu recibo no tiene FOSE: ${soles(p.sinFOSE.desglose.efectoAparatos)}.</p>`;
      }
    }
    avisos += r.avisosGen.map((t) => `<p class="aviso suave">${esc(t)}</p>`).join('');
    if (typeof r.valorMin !== 'number' || typeof r.valorMax !== 'number') {
      estado(true);
      cifra.innerHTML = `<p class="pre">No podemos estimar este consumo</p><div class="pastillas">${pastillas.join('')}</div>${faltanTxt}${avisos}`;
      desg.innerHTML = filas(r);
      barra.textContent = 'Sin estimación para este consumo';
      return;
    }
    const kTxt = r.kWhMin !== r.kWh ? `${kwhEntero(r.kWhMin)} a ${kwhEntero(r.kWh)}` : r.modo === 'con_recibo' ? kwhEntero(g.kWhRedondeado) : kwhEntero(r.kWh);
    estado(true);
    cifra.innerHTML = `<p class="pre">${parcial ? 'Cálculo parcial: tus aparatos completos costarían' : 'Usar tus aparatos te costaría'}</p>
      <p class="monto">${montoHero(r.valorMin, r.valorMax)}</p>
      <p class="post">más ${periodoTxt} · ${kTxt} · cifra aproximada</p>
      <div class="pastillas">${pastillas.join('')}</div>${faltanTxt}${avisos}${extra}`;
    desg.innerHTML = filas(r);
    barra.textContent = `${parcial ? 'Parcial: ' : ''}${montoHero(r.valorMin, r.valorMax).replace(/<[^>]+>/g, '')} ${periodoTxt}`;
  }

  // ---------- Desplegables ----------
  // Texto para el público, sin términos técnicos. El detalle está en «Fuentes y validación».
  function renderMetodo() {
    $('metodo').innerHTML = `
      <p>Calculamos la energía que usarán tus aparatos: su potencia, multiplicada por las horas al día, los días de uso y la cantidad de equipos.</p>
      <p>Si no conoces la potencia, en la mayoría de ventiladores y aires acondicionados usamos un valor de referencia de Osinergmin o de fichas técnicas de equipos que se venden en el Perú.</p>
      <p>A esa energía le aplicamos el precio de la luz de tu empresa, Luz del Sur o Pluz, según su tarifa residencial vigente.</p>
      <p>Como no sabemos cuánto consumes habitualmente, mostramos un rango. Si con estos aparatos superas los 140 kWh al mes, podrías perder el descuento FOSE y pagar más; en ese caso te avisamos. Es una estimación: tu recibo final puede variar.</p>`;
  }

  function renderFuentes(r) {
    const pls = D.pliegos.map((p) => `<li><a href="${esc(p.fuente.url)}">${esc(p.fuente.titulo)}</a>: vigente del ${fechaTxt(p.vigencia.desde)} al ${fechaTxt(p.vigencia.hasta)}.</li>`).join('');
    const pl = D.pliegos.find((p) => p.empresa === 'pluz');
    const modelos = new Map();
    for (const c of r.conv ?? []) for (const m of c.info.ref?.modelos ?? []) modelos.set(m.id, m);
    $('fuentes').innerHTML = `<ul>${pls}
      <li><a href="${esc(pl.alumbrado.fuente.url)}">${esc(pl.alumbrado.fuente.titulo)}</a>.</li>
      <li>Recargo FOSE ${D.fose.factorRecargo}: ${esc(D.fose.resolucion)}, leído en el <a href="${esc(D.fose.fuente.url)}">${esc(D.fose.fuente.titulo)}</a>.</li>
      <li>Mantenimiento y reposición: <a href="${esc(D.cargos.mantenimientoReposicion.fuente.url)}">${esc(D.cargos.mantenimientoReposicion.fuente.titulo)}</a>.</li>
      <li>Aporte rural: <a href="${esc(D.cargos.aporteRural.fuente.url)}">${esc(D.cargos.aporteRural.fuente.titulo)}</a>.</li>
      <li>Potencias de referencia: <a href="${esc(D.equipos.fuentesGenerales.osinergmin2023.url)}">${esc(D.equipos.fuentesGenerales.osinergmin2023.titulo)}</a>.</li>
      <li>Consejos de ahorro y seguridad: <a href="https://www.osinergmin.gob.pe/Paginas/Folletos/folletos/electricidad.html">Osinergmin, folleto «Uso seguro de la electricidad»</a> , <a href="https://www.gob.pe/institucion/minem/noticias/1336914-minem-brinda-recomendaciones-para-ahorrar-energia-electrica-durante-la-temporada-de-verano">MINEM, recomendaciones para ahorrar energía en verano</a> y <a href="https://elperuano.pe/noticia/287620-ola-de-calor-osinergmin-promueve-el-uso-eficiente-de-la-energia-electrica-en-el-verano">Osinergmin en El Peruano, 21 ene 2026 (refrigeradora)</a>.</li>
      ${[...modelos.values()].map((m) => `<li>Ficha <a href="${esc(m.url)}">${esc(m.nombre)}</a>: ${m.potenciaW.toLocaleString('en-US')} W.</li>`).join('')}</ul>
      <table class="t"><tbody>
      <tr><td>Tramos, cargo fijo, precio por kWh, FOSE y recargo 1.022</td><td>Validado</td></tr>
      <tr><td>Alumbrado público (Luz del Sur hasta 500 kWh, Pluz hasta 1,500 kWh)</td><td>Validado</td></tr>
      <tr><td>Alumbrado de Luz del Sur sobre 500 kWh</td><td>Pendiente</td></tr>
      <tr><td>Aporte rural</td><td>Estimado</td></tr>
      <tr><td>Potencias de referencia de aparatos</td><td>Ilustrativas</td></tr>
      <tr><td>Contraste con recibos reales</td><td>Pendiente</td></tr>
      </tbody></table>`;
  }

  // ---------- Ciclo ----------
  function recalcular() {
    let r;
    try { r = evaluar(); } catch (err) { $('cifra').innerHTML = `<p class="aviso">No se pudo calcular: ${esc(err.message)}</p>`; return; }
    ultimo = r;
    renderResultado(r);
    salidasTarjetas(r);
    renderMetodo(r);
    renderFuentes(r);
    actualizarBarra();
    for (const b of document.querySelectorAll('.empresa')) b.setAttribute('aria-checked', String(b.dataset.empresa === S.empresa));
    for (const b of document.querySelectorAll('[data-fose]')) b.setAttribute('aria-checked', String(b.dataset.fose === S.recibo.fose));
    for (const b of document.querySelectorAll('[data-conexion]')) b.setAttribute('aria-checked', String(b.dataset.conexion === S.recibo.conexion));
    window.claude?.hot?.snapshot?.(() => S);
  }

  function actualizarBarra() {
    $('barra').classList.toggle('oculta', resultadoVisible || !S.equipos.length);
    $('barra').classList.toggle('editando', editando);
  }

  function sincronizarCampos() {
  }

  // Lleva al lector al primer aparato al que le falta un dato y enfoca ese campo.
  function completar(uid) {
    const pendientes = S.equipos.filter((e) => aMotor(e).eq && consumoFalta(e));
    const e = (uid && S.equipos.find((x) => String(x.uid) === String(uid))) || pendientes[0];
    if (!e) return;
    if (e.categoria === 'otros') $('mas-aparatos').open = true;
    else if (!S.abiertas.includes(e.categoria)) { S.abiertas.push(e.categoria); renderMosaicos(); recalcular(); }
    const card = document.querySelector(`.tarjeta[data-uid="${e.uid}"]`);
    card?.scrollIntoView?.({ block: 'center' });
    card?.querySelector('input[type=number]')?.focus({ preventScroll: true });
  }
  function consumoFalta(e) {
    const { eq } = aMotor(e);
    if (eq.metodo === 'potencia') return !(eq.potenciaW > 0);
    if (eq.metodo === 'medido_kwh_hora') return !(eq.kWhPorHora > 0);
    if (eq.metodo === 'etiqueta_kwh_anio') return !(eq.kWhAnio > 0);
    return false;
  }

  const hayDatos = () => S.equipos.length > 0 || S.empresa || S.recibo.kWh !== '' || S.recibo.dias !== '';
  function pedirReinicio() {
    if (!hayDatos()) { reiniciar(); return; }
    $('confirmar-reinicio').hidden = false;
    $('si-reiniciar').focus();
  }
  function reiniciar() {
    $('confirmar-reinicio').hidden = true;
    ocultarDeshacer();
    S = estadoInicial();
    for (const d of document.querySelectorAll('.secundarias details, #mas-aparatos')) d.open = false;
    sincronizarCampos();
    renderMosaicos();
    recalcular();
    $('t1').scrollIntoView?.({ block: 'start' });
    $('categorias').querySelector('.cat')?.focus({ preventScroll: true });
  }

  // Quitar (desmarcando o con el botón) saca el aparato del cálculo al instante y ofrece deshacer.
  let quitado = null; let relojDeshacer;
  function ocultarDeshacer() { clearTimeout(relojDeshacer); quitado = null; $('deshacer').hidden = true; }
  function quitarEquipo(es, enfocar) {
    const lista = (Array.isArray(es) ? es : [es]).filter((x) => S.equipos.includes(x));
    if (!lista.length) return;
    const nombre = lista.length > 1 ? `${lista.length} × ${nombreBase(lista[0]).toLowerCase()}` : nombreDe(lista[0]).toLowerCase();
    quitado = lista.map((e) => ({ e, idx: S.equipos.indexOf(e) }));
    S.equipos = S.equipos.filter((x) => !lista.includes(x));
    renderMosaicos();
    recalcular();
    $('deshacer-txt').textContent = `Quitaste ${nombre}.`;
    $('deshacer').hidden = false;
    clearTimeout(relojDeshacer);
    relojDeshacer = setTimeout(ocultarDeshacer, 10000);
    (enfocar ? document.querySelector(enfocar) : $('btn-deshacer'))?.focus({ preventScroll: true });
  }
  function deshacer() {
    if (!quitado) return;
    const items = quitado;
    for (const { e, idx } of items) S.equipos.splice(Math.min(idx, S.equipos.length), 0, e);
    const e = items[0].e;
    if (e.categoria !== 'otros' && !S.abiertas.includes(e.categoria)) S.abiertas.push(e.categoria);
    ocultarDeshacer();
    renderMosaicos();
    recalcular();
    if (e.categoria === 'otros') $('mas-aparatos').open = true;
    const card = document.querySelector(`.tarjeta[data-uid="${e.uid}"]`);
    card?.scrollIntoView?.({ block: 'nearest' });
    card?.querySelector('button')?.focus({ preventScroll: true });
  }

  function elegirMosaico(id, categoria, tipo) {
    const ya = S.equipos.filter((e) => e.mosaico === id);
    if (ya.length) { quitarEquipo(ya, categoria === 'otros' ? `[data-otro="${tipo}"]` : `[data-mosaico="${id}"]`); return; }
    S.equipos.push(nuevoEquipo(id, categoria, tipo));
    renderMosaicos();
    recalcular();
    const nuevo = S.equipos.find((e) => e.mosaico === id);
    if (nuevo) {
      if (categoria === 'otros') $('mas-aparatos').open = true;
      document.querySelector(`.tarjeta[data-uid="${nuevo.uid}"]`)?.scrollIntoView?.({ block: 'nearest' });
    }
  }

  function enlazar() {
    document.addEventListener('click', (ev) => {
      const t = ev.target.closest('button');
      if (!t) return;
      if (t.id === 'reiniciar') { pedirReinicio(); return; }
      if (t.id === 'si-reiniciar') { reiniciar(); return; }
      if (t.id === 'btn-deshacer') { deshacer(); return; }
      if (t.id === 'no-reiniciar') { $('confirmar-reinicio').hidden = true; $('reiniciar').focus(); return; }
      if (t.dataset.accionGlobal === 'completar') { completar(t.dataset.uidCompletar); return; }
      if (t.dataset.categoria) { const c = t.dataset.categoria; S.abiertas = S.abiertas.includes(c) ? S.abiertas.filter((x) => x !== c) : [...S.abiertas, c]; renderMosaicos(); recalcular(); return; }
      if (t.dataset.mosaico) { const m = mosaicoDe(t.dataset.mosaico); elegirMosaico(m.id, m.categoria, m.tipo); return; }
      if (t.dataset.otro) { elegirMosaico(`otro:${t.dataset.otro}`, 'otros', t.dataset.otro); return; }
      if (t.dataset.empresa) { S.empresa = t.dataset.empresa; recalcular(); return; }
      if (t.dataset.fose) { S.recibo.fose = t.dataset.fose; recalcular(); return; }
      if (t.dataset.conexion) { S.recibo.conexion = t.dataset.conexion; recalcular(); return; }
      if (t.dataset.abrir) { const d = $(t.dataset.abrir); d.open = true; d.scrollIntoView?.({ block: 'start' }); d.querySelector('input')?.focus({ preventScroll: true }); return; }
      const host = t.closest('[data-uid]');
      if (!host) return;
      const e = S.equipos.find((x) => x.uid === Number(host.dataset.uid));
      if (!e) return;
      if (t.dataset.variante || t.dataset.capacidad) {
        const sel = t.dataset.variante ? `[data-variante="${t.dataset.variante}"]` : `[data-capacidad="${t.dataset.capacidad}"]`;
        if (t.dataset.variante) e.tipo = t.dataset.variante; else { e.capacidad = Number(t.dataset.capacidad); e.btuh = e.capacidad; }
        if (!entradasDe(e).some(([k]) => k === e.entrada)) e.entrada = entradasDe(e)[0][0];
        renderTarjetas(); recalcular();
        document.querySelector(`.tarjeta[data-uid="${e.uid}"] ${sel}`)?.focus();
        return;
      }
      const a = t.dataset.accion;
      if (!a) return;
      if (a === 'quitar') { quitarEquipo(e); return; }
      if (a === 'separar') {
        // Divide la tarjeta en una por unidad, con los mismos datos, para que cada una tenga su potencia.
        const hs = porUnidad(e) ? unidadesHoras(e) : Array(e.cantidad).fill(e.horasDia);
        const copias = hs.slice(1).map((h) => ({ ...e, uid: S.uid++, cantidad: 1, distintas: false, horasUnidad: [], horasDia: h }));
        Object.assign(e, { cantidad: 1, distintas: false, horasUnidad: [], horasDia: hs[0] });
        S.equipos.splice(S.equipos.indexOf(e) + 1, 0, ...copias);
        renderMosaicos(); recalcular();
        const card = document.querySelector(`.tarjeta[data-uid="${copias[0].uid}"]`);
        card?.scrollIntoView?.({ block: 'nearest' });
        (card?.querySelector('[data-k=potenciaW]') ?? card?.querySelector('button'))?.focus({ preventScroll: true });
        return;
      }
      if (a === 'duplicar') {
        const n = nuevoEquipo(e.mosaico, e.categoria, e.tipo);
        if (e.categoria === 'aire') { n.capacidad = e.capacidad; n.btuh = e.capacidad; }
        S.equipos.splice(S.equipos.indexOf(e) + 1, 0, n);
        renderMosaicos(); recalcular();
        const card = document.querySelector(`.tarjeta[data-uid="${n.uid}"]`);
        card?.scrollIntoView?.({ block: 'nearest' });
        card?.querySelector('button')?.focus({ preventScroll: true });
        return;
      }
      if (a === 'usar-mia') {
        // Parte de la referencia para que el cálculo no se detenga mientras escribe la suya.
        const ref = aMotor(e).info.ref;
        if (e.potenciaW === '' && ref) { const w = e.categoria === 'aire' ? (ref.ok ? ref.maxW : null) : ref.potenciaW; if (w) e.potenciaW = String(w); }
        e.entrada = 'potencia'; renderTarjetas(); recalcular(); document.getElementById(`eq${e.uid}-w`)?.focus(); return; }
      if (a === 'usar-kw') { e.potenciaW = t.dataset.w; renderTarjetas(); recalcular(); document.getElementById(`eq${e.uid}-w`)?.focus(); return; }
      if (a === 'usar-ref') { e.entrada = 'referencia'; renderTarjetas(); recalcular(); return; }
      if (a === 'mas-cant' || a === 'menos-cant') {
        const antes = e.cantidad;
        e.cantidad = a === 'mas-cant' ? Math.min(50, e.cantidad + 1) : Math.max(1, e.cantidad - 1);
        if (e.distintas) e.horasUnidad = unidadesHoras(e);
        if (e.distintas && e.cantidad === 1) { e.horasDia = e.horasUnidad[0] ?? e.horasDia; e.distintas = false; }
        // Cambia la forma de la tarjeta al pasar de 1 a 2 unidades, o con horas por unidad.
        if (e.distintas || (antes === 1) !== (e.cantidad === 1)) {
          renderTarjetas(); recalcular();
          document.querySelector(`.tarjeta[data-uid="${e.uid}"] [data-accion="${a}"]`)?.focus();
          return;
        }
      }
      if (a === 'mas-h') e.horasDia = Math.min(24, e.horasDia + 0.5);
      if (a === 'menos-h') e.horasDia = Math.max(0, e.horasDia - 0.5);
      recalcular();
    });
    $('m1').addEventListener('input', (ev) => {
      const t = ev.target;
      const card = t.closest('.tarjeta');
      if (!card || !t.dataset.k) return;
      const e = S.equipos.find((x) => x.uid === Number(card.dataset.uid));
      const k = t.dataset.k;
      if (k === 'distintas') {
        e.distintas = t.checked;
        if (e.distintas) e.horasUnidad = Array(e.cantidad).fill(e.horasDia);
        else e.horasDia = Math.max(...unidadesHoras(e));
        renderTarjetas(); recalcular(); document.getElementById(t.id)?.focus(); return;
      }
      if (k === 'horaUnidad') { e.horasUnidad = unidadesHoras(e); e.horasUnidad[Number(t.dataset.i)] = t.value === '' ? e.horasDia : Math.min(24, Math.max(0, Number(t.value))); recalcular(); return; }
      e[k] = k === 'horasDia' ? Number(t.value) : t.value;
      if (k === 'entrada') { renderTarjetas(); recalcular(); document.getElementById(t.id)?.focus(); return; }
      recalcular();
    });
    $('sumar-otro').addEventListener('click', () => { $('m1').scrollIntoView?.({ block: 'start' }); $('categorias').querySelector('.cat')?.focus({ preventScroll: true }); });
    // Mientras se escribe en un campo, la barra se oculta para no tapar lo que se edita.
    const esCampo = (el) => el?.matches?.('input[type=number], input[type=date], select');
    document.addEventListener('focusin', (ev) => { if (esCampo(ev.target)) { editando = true; actualizarBarra(); } });
    document.addEventListener('focusout', (ev) => { if (esCampo(ev.target)) { editando = false; actualizarBarra(); } });
    // La barra inferior se oculta cuando el resultado está a la vista.
    if ('IntersectionObserver' in window) {
      const vigia = new IntersectionObserver((ents) => { for (const en of ents) resultadoVisible = en.isIntersecting; actualizarBarra(); }, { threshold: 0.15 });
      vigia.observe($('resultado'));
    }
  }

  async function iniciar(guardado) {
    try { D = await cargarDatos(); } catch (err) { $('cifra').innerHTML = `<p class="aviso">${esc(err.message)}</p>`; return; }
    S = guardado && guardado.v === 2 && Array.isArray(guardado.equipos) ? (({ escenarios, ...resto }) => ({ abiertas: [], ...resto }))(guardado) : estadoInicial();
    sincronizarCampos();
    renderMosaicos();
    enlazar();
    recalcular();
  }

  const hot = window.claude?.hot;
  if (hot?.ready) hot.ready((d) => iniciar(d)); else iniciar(hot?.data ?? null);
}
