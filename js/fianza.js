/* Borradores de carta fianza (Word): lo que el área prepara para el banco que emite la fianza.
   · Interbank, emisión:    borrador de la fianza (modelo) + solicitud de emisión
   · Interbank, renovación: solicitud de renovación
   · BCP (emisión y renovación): Anexo C (un anexo por cada fianza)
   Los textos están tomados de los formatos que usa el área. Todo ocurre en el navegador; no se sube nada a ningún servidor. */
(function () {
  'use strict';
  const C = window.CLAUSULA, P = C.P, BL = C.BL, fechaLarga = C.fechaLarga;
  const num = (v) => Number(String(v == null ? '' : v).replace(/,/g, '')) || 0;
  const money = (n) => 'S/ ' + num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const limpia = (s) => String(s == null ? '' : s).replace(/\*/g, '').trim();
  const PUNTOS = '..................................................';
  const v = (s, pun) => limpia(s) || (pun || PUNTOS);
  function enLetras(n) { // "DOSCIENTOS SETENTA MIL con 50/100 SOLES"
    n = Math.round(num(n) * 100) / 100; const ent = Math.floor(n), cent = Math.round((n - ent) * 100);
    return `${String(C.letras(ent)).toUpperCase()} con ${String(cent).padStart(2, '0')}/100 SOLES`;
  }
  const monto = (n) => num(n) ? `${money(n)} (${enLetras(n)})` : PUNTOS;
  const DIAS = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
  function fechaCab(iso) { // "LIMA, MARTES 27 DE ENERO DEL 2026"
    const [y, m, d] = String(iso).split('-').map(Number); if (!y) return 'LIMA, ____ DE ________ DEL ____';
    return `LIMA, ${DIAS[new Date(y, m - 1, d).getDay()]} ${d} DE ${MESES[m - 1].toUpperCase()} DEL ${y}`;
  }
  function fechaCorta(iso) { const [y, m, d] = String(iso).split('-').map(Number); return y ? `${d} de ${MESES[m - 1]} de ${y}` : '.. de ................ de ....'; }
  const IBK = { razon: 'BANCO INTERNACIONAL DEL PERÚ S.A.A.', oficina: 'Av. Carlos Villarán 140, Lima 13' };
  const BCP = { razon: 'BANCO DE CRÉDITO DEL PERÚ' };

  /* ---- qué falta: se avisa, pero el borrador se puede bajar con puntos para completar a mano ---- */
  function faltas(d, doc) {
    const f = [];
    if (!limpia(d.empresa && d.empresa.razon)) f.push('la empresa constructora');
    if (!limpia(d.empresa && d.empresa.ruc)) f.push('el RUC de la empresa');
    if (!limpia(d.benef)) f.push('el banco beneficiario');
    if (!num(d.importe)) f.push('el importe');
    if (!limpia(d.comprador)) f.push('el nombre del comprador');
    if (!limpia(d.inmueble)) f.push('el inmueble');
    if (doc === 'borrador') { if (!limpia(d.predio)) f.push('la dirección del predio'); if (!limpia(d.partida)) f.push('la partida electrónica'); if (!d.fechaContrato) f.push('la fecha del contrato de compraventa'); if (!limpia(d.ctaRecaudadora)) f.push('la cuenta recaudadora'); if (!limpia(d.plazo)) f.push('el vencimiento'); }
    if (doc === 'solicitud' && !limpia(d.plazo)) f.push('el vencimiento');
    if (doc === 'renovacion') { if (!limpia(d.nFianza)) f.push('el N° de la carta fianza'); if (!limpia(d.plazo)) f.push('el plazo de renovación'); }
    return f;
  }

  /* ---- Interbank · borrador de la carta fianza (modelo) ---- */
  function borradorXml(d) {
    const E = d.empresa, B = limpia(d.benef).toUpperCase() || PUNTOS, comp = v(d.comprador).toUpperCase(), inm = v(d.inmueble);
    const t = (s, o) => P(s, { jc: 'both', ...(o || {}) });
    return [
      P(`**CARTA FIANZA Nro.**`, { jc: 'left' }), P(`Vencimiento:\t\t${v(d.plazo, '________').toUpperCase()}`, { jc: 'right' }), P(`Importe:\t\t${money(d.importe)}`, { jc: 'right' }), P(fechaCab(d.fecha), { jc: 'right' }), BL,
      P(`Sr. (es)\t**${B}**`, { jc: 'left' }), BL, P('Muy Señor(es) nuestro(s):', { jc: 'left' }), BL,
      t(`Por la presente prestamos fianza ante ustedes y por orden de **${v(E.razon).toUpperCase()}**, bajo los siguientes términos y condiciones:`), BL,
      t(`**1.1. Importe:** ${monto(d.importe)}`),
      t('**1.2. Obligaciones garantizadas:**'),
      t(`1. Mediante contrato de fecha ${v(d.fechaContrato ? fechaLarga(d.fechaContrato) : '', '____ de ________ de ____')}, ${v(E.razon).toUpperCase()}, (en adelante La Constructora), esta se ha obligado a transferir a los señores ${comp}, la siguiente unidad inmobiliaria de propiedad exclusiva (en adelante El Inmueble):`, { ind: 284 }),
      t(`* unidad inmobiliaria identificada como ${inm}`, { ind: 568 }),
      t(`La venta de El Inmueble incluye los porcentajes de áreas comunes correspondientes. El Inmueble formará parte del Proyecto Inmobiliario que se viene construyendo sobre el predio de propiedad de La Constructora, situado en ${v(d.predio, '____________________')} e inscrito en la Partida Electrónica N° ${v(d.partida, '________')} del Registro de la Propiedad Inmueble de LIMA.`, { ind: 284 }),
      t('2. En el contrato detallado en el numeral precedente, y en relación con El Inmueble, La Constructora, se obligó a:', { ind: 284 }),
      t('(i) Culminar su construcción y entregarlos, en las condiciones acordadas en el contrato de compraventa.', { ind: 568 }),
      t(`(ii) Entregar copia literal que acredite la inscripción en el Registro Público correspondiente de: (a) Declaratoria de fábrica acorde con las normas del Reglamento Nacional de Construcciones, (b) La independización de El Inmueble, y, de ser el caso, (c) El Reglamento interno de propiedad horizontal correspondiente. Dicha copia literal no deberá registrar cargas ni gravámenes, con excepción de la primera hipoteca a favor del ${IBK.razon}.`, { ind: 568 }),
      t(`(iii) Inscribir primera y preferente hipoteca, a favor del ${B}, sobre El Inmueble.`, { ind: 568 }),
      t(`3. Por el presente instrumento, el ${IBK.razon}, garantiza a La Constructora, frente al ${B} por el cumplimiento debido y oportuno de las obligaciones precisadas en el numeral 2 anterior, y la emisión de la minuta de levantamiento de hipoteca sobre El Inmueble, debidamente suscrita por sus representantes legales con poderes suficientes, así como la suscripción de la escritura pública correspondiente, contra recepción de la presente fianza y sus renovaciones. Cumplidas las obligaciones garantizadas, esta fianza quedará extinguida.`, { ind: 284 }),
      t(`**1.3 Fecha de vencimiento:** ${v(d.plazo, '________').toUpperCase()}`),
      t(`**1.4 Lugar de notificación.** A través de la Oficina Principal ubicada en ${IBK.oficina}`), BL,
      t('**2.1. Condiciones de la presente fianza:** Esta fianza tiene el carácter de solidaria, irrevocable e incondicional, no podrá exceder por ningún concepto de la cantidad arriba indicada, no tiene más condiciones que las aquí expuestas y su ejecución es inmediata a su solicitud.'),
      t(`**2.2 Vigencia:** Para que la presente fianza entre en vigencia, el cheque de gerencia que emitan por el desembolso del crédito hipotecario otorgado a sus clientes ${comp}, deberá ser girado a nombre de nuestro afianzado la empresa ${v(E.razon).toUpperCase()} y del ${IBK.razon}, en forma conjunta y deberá incluir la cláusula “para abono en cuenta” para ser abonado en la cuenta recaudadora N.º ${v(d.ctaRecaudadora, '________________')} abierta en ${IBK.razon}`),
      t('**2.3. Plazo:** La presente carta fianza vencerá indefectiblemente en la fecha indicada en el numeral 1.3 precedente.'),
      t('**2.4. Requerimiento:**'),
      t('a. Plazo de requerimiento: Cualquier requerimiento de pago de la presente fianza, para ser válido, deberá ser notificado dentro del plazo de vigencia de la fianza o a lo sumo dentro del plazo previsto en el artículo 1898 del Código Civil.', { ind: 284 }),
      t('b. Formalidad de la Notificación: El requerimiento de renovación o pago, deberá efectuarse mediante carta notarial.', { ind: 284 }),
      t('c. Lugar de Notificación: La notificación deberá ser presentada en nuestra oficina ubicada en la dirección indicada en el numeral 1.4 del presente documento.', { ind: 284 }),
      t('d. Importe Máximo: La obligación de pago, de conformidad con el artículo 1872 del Código Civil, será por el importe que indique el beneficiario en la comunicación referida en el literal “b” que antecede, sin exceder el monto señalado en el numeral 1.1 del presente documento. En caso de formularse requerimiento de pago por un importe menor, se entenderá que el beneficiario renuncia a todo pago adicional, no admitiéndose nuevos requerimientos de pago, aun cuando el plazo de vencimiento o ejecución de esta fianza no hubiera vencido.', { ind: 284 }),
      t('e. Pago: El pago será efectuado mediante cheque de gerencia emitido a la orden del beneficiario; que se pondrá a su disposición en el domicilio señalado en el literal “c” precedente y se entregará contra devolución del original de la presente carta fianza y sus eventuales renovaciones.', { ind: 284 }),
      t('**2.5. Renovaciones:** En el supuesto de requerirse la renovación de la presente fianza, será facultad y no obligación del emisor concederla. De hacerlo, deberá constar por escrito, en documento que formará parte integrante de esta fianza. Si se requiere alternativamente su renovación o pago, la renovación que acepte el emisor lo liberará del requerimiento original de pago.'),
      t('**2.6. Pluralidad de Beneficiarios:** De haberse otorgado la presente fianza a favor de más de un beneficiario, facultados a ejecutarla indistintamente, los términos del requerimiento de pago o renovación recibido en primer lugar de uno de los beneficiarios, primará sobre los posteriores que dirijan los demás beneficiarios y tengan distinto alcance o condición. El pago se efectuará según lo indicado en el literal e, del numeral 2.4 precedente.'),
      t('**2.7. Cesión:** La presente fianza no surtirá efecto alguno respecto de terceros distintos al beneficiario en cuyo favor se haya expedido, salvo que la cesión de la acreencia a la que esta fianza garantiza, haya sido comunicada por escrito al emisor y éste haya aceptado expresamente, mediante documento escrito, prestar su fianza a favor del nuevo acreedor.'),
      t('**2.8. Ineficacia de la presente fianza:** La presente fianza no surtirá ningún efecto si la acreencia garantizada resulta de un contrato de mutuo dinerario y el acreedor no fuese una empresa del sistema financiero nacional, o un banco o financiera del exterior.'), BL,
      P('Atentamente,', { jc: 'left' }), P('**INTERBANK**', { jc: 'left' })
    ].join('');
  }

  /* ---- Interbank · carta de solicitud (emisión o renovación) ---- */
  function firmaEmpresa(d) {
    const E = d.empresa;
    return [BL, BL, P('___________________________', { jc: 'left' }), P(`**${v(E.rep, '________________').toUpperCase()}**`, { jc: 'left' }), P(String(E.repCargo === 'Gerente' || !E.repCargo ? 'GERENTE GENERAL' : E.repCargo).toUpperCase(), { jc: 'left' }), P(v(E.razon).toUpperCase(), { jc: 'left' }),
      P(`${v(E.domicilio, '')}`, { jc: 'left' })].join('');
  }
  const cab = (d) => [P(`Lima ${fechaCorta(d.fecha)}`, { jc: 'left' }), BL, P('Señores:\t**INTERBANK**', { jc: 'left' }), P('\t\tLA VICTORIA', { jc: 'left' }), BL];
  function solicitudXml(d) {
    const E = d.empresa;
    return [...cab(d), P('**Referencia:**\t**SOLICITUD DE CARTA FIANZA**', { jc: 'left' }), BL,
      P(`Por medio de la presente, la empresa **${v(E.razon).toUpperCase()}**, identificada con RUC ${v(E.ruc, '___________')}, con domicilio fiscal en ${v(E.domicilio, '____________________')}, solicitamos la EMISIÓN de 1 carta fianza:`), BL,
      P(`**IMPORTE**\t\t: ${monto(d.importe)}`, { ind: 2268, hang: 2268, jc: 'left' }), P(`**PROYECTO**\t\t: ${v(d.proyecto, '________').toUpperCase()}`, { jc: 'left' }),
      P(`**INMUEBLE**\t\t: ${v(d.inmueble, '________').toUpperCase()}`, { ind: 2268, hang: 2268, jc: 'left' }), P(`**VENCIMIENTO**\t: ${v(d.plazo, '________').toUpperCase()}`, { jc: 'left' }),
      P(`**COMPRADOR**\t: ${v(d.comprador, '________').toUpperCase()}`, { ind: 2268, hang: 2268, jc: 'left' }), P(`**BENEFICIARIO**\t: ${v(d.benef, '________').toUpperCase()}`, { jc: 'left' }),
      P(`**CTA. LIBRE**\t\t: N.º ${v(d.ctaLibre, '________________')}`, { jc: 'left' }), BL,
      P('Sin otro particular, quedamos de ustedes.'), BL, P('Atentamente'), firmaEmpresa(d)].join('');
  }
  function renovacionXml(d) {
    const E = d.empresa;
    return [...cab(d), P('**Referencia:**\t**RENOVACIÓN DE CARTA FIANZA**', { jc: 'left' }), BL,
      P(`Por medio de la presente, la empresa **${v(E.razon).toUpperCase()}**, identificada con R.U.C. N.º ${v(E.ruc, '___________')}, con domicilio fiscal en ${v(E.domicilio, '____________________')}, solicita la renovación de la siguiente carta fianza:`), BL,
      P(`**CARTA FIANZA N.º**\t: ${v(d.nFianza, '____________')}`, { jc: 'left' }), P(`**IMPORTE**\t\t: ${money(d.importe)}`, { jc: 'left' }), P(`**PLAZO DE RENOVACIÓN**\t: ${v(d.plazo, '________').toUpperCase()}`, { jc: 'left' }),
      P(`**PROYECTO**\t\t: ${v(d.proyecto, '________').toUpperCase()}`, { jc: 'left' }), P(`**INMUEBLE**\t\t: ${v(d.inmueble, '________').toUpperCase()}`, { jc: 'left' }),
      P(`**COMPRADOR**\t\t: ${v(d.comprador, '________').toUpperCase()}`, { jc: 'left' }), P(`**BENEFICIARIO**\t\t: ${v(d.benef, '________').toUpperCase()}`, { jc: 'left' }), BL,
      P(`La cuenta de cargo para la renovación es la N.º ${v(d.ctaLibre, '________________')}.`), BL, P('Sin otro particular, quedamos de ustedes.'), BL, P('Atentamente,'), firmaEmpresa(d)].join('');
  }

  /* ---- BCP · Anexo C: solicitud de emisión de carta fianza (un anexo por cada fianza) ---- */
  function anexoCXml(d) {
    const E = d.empresa, tc = d.tipoCredito || '', mk = (k) => (tc === k ? '[X] ' : '[  ] ');
    const l = (s) => P(s, { jc: 'left' }), dp = (a, b) => l(`${a}\t${b}`);
    const ren = d.tipo === 'renov';
    return [P('Op. No. ...............', { jc: 'left' }), P('**ANEXO C**', { jc: 'center' }), P('**SOLICITUD DE EMISIÓN DE CARTA FIANZA**', { jc: 'center' }), BL,
      l(`Lima, ${fechaCorta(d.fecha)}`), BL, l('Señores'), l('**BANCO DE CRÉDITO DEL PERÚ**'), l('Presente.-'), BL,
      dp('Att.:', v(d.sectorista)), dp('Ref.:', `Financiamiento para la Construcción ${v(E.razon).toUpperCase()}, RUC ${v(E.ruc, '___________')}, Proyecto ${v(d.proyecto, '________').toUpperCase()}`), BL,
      l(`Adquirente fue evaluado para otorgamiento de Crédito Hipotecario por el BCP:      Sí ${d.evaluadoBcp === 'si' ? '[X]' : '____'}     No ${d.evaluadoBcp === 'no' ? '[X]' : '____'}`),
      l(`Nombre del colaborador BCP que evaluó al Adquirente:   ${v(d.colaboradorBcp, '______________')}`), BL, l('De nuestra consideración:'), BL,
      P(`Por medio del presente, y conforme a lo establecido en el numeral (i) de la Cláusula Octava del Contrato Marco de Financiamiento para la Construcción de fecha ${d.fechaMarco ? fechaCorta(d.fechaMarco) : '................'} suscrito con ustedes, bajo nuestra responsabilidad, sírvanse emitir una Carta Fianza solidaria, con renuncia al beneficio de excusión, de ejecución inmediata y a simple requerimiento del beneficiario, incondicionada, bajo las siguientes referencias, cuya copia formará parte integrante de esta solicitud:`), BL,
      dp('Beneficiario(s):', v(d.benef).toUpperCase()), dp('Deudor Garantizado:', v(E.razon).toUpperCase()), dp('Monto:', monto(d.importe)), dp('Plazo de Vencimiento:', v(d.plazo).toUpperCase()),
      dp('Obligación Garantizada:', `${ren && d.nFianza ? `Renovación de la Carta Fianza N° ${limpia(d.nFianza)}. ` : ''}Entrega de la minuta de levantamiento de hipoteca del ${v(d.inmueble, '________')} del Proyecto ${v(d.proyecto, '________')}, adquirido por ${v(d.comprador, '________')}.`),
      dp('Condiciones Especiales:', ren ? 'Renovación de la carta fianza indicada' : PUNTOS), dp('Número de cuenta crediobra:', v(d.ctaCrediobra)),
      dp('Fecha de firma de minuta de compraventa:', d.fechaContrato ? fechaCorta(d.fechaContrato) : PUNTOS), dp('Fecha de firma de adenda:', PUNTOS), dp('Fecha de inscripción de primera y preferencial hipoteca:', PUNTOS),
      l(`Tipo de crédito:   ${mk('tradicional')}Tradicional     ${mk('mivivienda')}MiVivienda     ${mk('fondeo')}MiVivienda fondeo propio`),
      dp('N° de cuenta para cargo de comisión por emisión de carta fianza:', v(d.ctaComision)), BL,
      P(`Asimismo, y en cumplimiento del requisito contemplado en el segundo párrafo del numeral (ii) de la Cláusula Octava del contrato antes referido, adjuntamos a la presente comunicación los documentos que acreditan haber cumplido con depositar en la “Cuenta Corriente Especial” N° ${v(d.ctaEspecial, '................')} abierta a nuestro nombre o del Fiduciario ................, la cantidad de ${num(d.montoInicial) ? `${money(d.montoInicial)} (${enLetras(d.montoInicial)})` : 'US$ / S/ ................ (.................................................. y 00/100 Dólares de los Estados Unidos de América / Soles)'}, correspondientes a un pago a cuenta/cuota inicial efectuado por ${v(d.comprador, '..................................................')} referente a la venta del ${v(d.inmueble, 'departamento N° ....')} que forma parte del Proyecto.`),
      BL, l('Atentamente,'), BL, BL, l('____________________________'), l(`**${v(E.razon).toUpperCase()}**`), l('[Nombre/razón/denominación social]')].join('');
  }

  const XML = { borrador: borradorXml, solicitud: solicitudXml, renovacion: renovacionXml, anexoc: anexoCXml };
  const docx = (d, doc) => C.docx(d, XML[doc](d));
  const nombreArchivo = (d, doc) => {
    const base = { borrador: 'Borrador_carta_fianza_Interbank', solicitud: 'Solicitud_emision_carta_fianza_Interbank', renovacion: 'Solicitud_renovacion_carta_fianza_Interbank', anexoc: 'Anexo_C_BCP' }[doc];
    return `${base}_${String(d.inmueble || '').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 30)}_${String(d.comprador || '').split(/[ ,]+/)[0]}.docx`;
  };
  // qué documentos corresponden según quién emite y si es emisión o renovación
  const DOCS = {
    'IBK:emision': [['borrador', 'Borrador de la fianza (modelo Interbank)'], ['solicitud', 'Solicitud de emisión a Interbank']],
    'IBK:renov': [['renovacion', 'Solicitud de renovación a Interbank']],
    'BCP:emision': [['anexoc', 'Anexo C (solicitud de emisión al BCP)']],
    'BCP:renov': [['anexoc', 'Anexo C de renovación (uno por cada fianza)']]
  };
  window.FIANZA = { docx, faltas, nombreArchivo, DOCS, enLetras, money };
})();
