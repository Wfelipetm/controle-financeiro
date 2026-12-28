/* Extratos para enviar a quem vai pagar: clientes da Planilha Principal e estabelecimentos.
 * Gera o HTML que vira PDF (A4). Roda no processo principal e também na prévia do navegador. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    // logo da cliente embutido no PDF (o arquivo fica junto da tela do sistema)
    let logo = '';
    try { logo = 'data:image/svg+xml;base64,' + require('fs').readFileSync(require('path').join(__dirname, 'renderer', 'img', 'logo-acai-da-gi.svg')).toString('base64'); } catch (_) { /* sem logo: usa a sigla */ }
    module.exports = factory(require('./renderer/core.js'), logo);
  } else root.Extrato = factory(root.Core, root.EXTRATO_LOGO || '');
})(typeof self !== 'undefined' ? self : this, function (Core, LOGO) {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const EMISSOR = 'Açaí da Gi';
  const SIGLA = 'AG';

  // Documento sóbrio: tinta escura, um roxo profundo só para a marca e o valor final, réguas finas.
  const CSS_EXTRATO = `
    body { --tinta: #1d1830; --suave: #6a6380; --regua: #e3dcee; --fundo: #f6f3fb; --marca: #3f1a86; --marca-2: #5b2bb5; --verde: #1f6b3a; --vermelho: #b3261e; }
    @page { size: A4; margin: 15mm 15mm 18mm; }
    @media screen { body { padding: 15mm; } }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; font-size: 9.5pt; color: var(--tinta); line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .extrato + .extrato { break-before: page; }
    .num { font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }

    .cab { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 14px; border-bottom: 2px solid var(--tinta); }
    .marca { display: flex; align-items: center; gap: 11px; }
    .logo { width: 62px; height: 62px; border-radius: 50%; display: block; }
    .sigla { width: 40px; height: 40px; border-radius: 9px; background: var(--marca); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 13pt; letter-spacing: .5px; }
    .emissor { font-size: 15pt; font-weight: 700; letter-spacing: -.2px; line-height: 1.1; }
    .emissor small { display: block; font-size: 8pt; font-weight: 400; color: var(--suave); letter-spacing: .3px; margin-top: 2px; }
    .doc { text-align: right; }
    .doc .tipo { font-size: 8pt; font-weight: 700; letter-spacing: 1.6px; text-transform: uppercase; color: var(--marca-2); }
    .doc .ref { font-size: 14pt; font-weight: 600; margin-top: 2px; }

    .meta { display: grid; grid-template-columns: 1.7fr 1.3fr 1fr; border: 1px solid var(--regua); border-radius: 6px; margin-top: 14px; }
    .meta > div { padding: 8px 12px; border-left: 1px solid var(--regua); min-width: 0; }
    .meta > div:first-child { border-left: 0; }
    .rot { font-size: 7.2pt; font-weight: 700; letter-spacing: 1.1px; text-transform: uppercase; color: var(--suave); }
    .val { font-size: 10pt; font-weight: 600; margin-top: 2px; overflow-wrap: anywhere; }
    .meta .val { white-space: nowrap; overflow-wrap: normal; } .meta .destaque { white-space: normal; overflow-wrap: anywhere; }
    .meta .destaque { font-size: 12pt; font-weight: 700; }

    .resumo { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
    .resumo > div { background: var(--fundo); border-radius: 6px; padding: 9px 12px; }
    .resumo .val { font-size: 12.5pt; font-weight: 700; font-variant-numeric: tabular-nums; }
    .resumo .forte { background: var(--marca); color: #fff; }
    .resumo .forte .rot { color: #d9ccf3; }

    h2 { font-size: 8pt; font-weight: 700; letter-spacing: 1.4px; text-transform: uppercase; color: var(--suave); margin: 18px 0 6px; }
    table { width: 100%; border-collapse: collapse; }
    thead th { font-size: 7.6pt; font-weight: 700; letter-spacing: .9px; text-transform: uppercase; color: var(--suave); text-align: left; padding: 6px 8px; border-bottom: 1.5px solid var(--tinta); }
    thead th.num { text-align: right; }
    tbody td { padding: 4px 8px; border-bottom: 1px solid var(--regua); vertical-align: top; }
    tbody tr { break-inside: avoid; }
    tr.venda-ini td { border-top: 1px solid #cfc5e0; }
    td.data { color: var(--suave); white-space: nowrap; }
    td.qtd { text-align: center; color: var(--suave); width: 9%; }
    tr.sub td { border-bottom: 1px solid #cfc5e0; color: var(--suave); font-size: 8.6pt; padding-top: 3px; padding-bottom: 6px; }
    tr.sub td.num { color: var(--tinta); font-weight: 600; }
    .ent { color: var(--verde); } .sai { color: var(--vermelho); }
    .tipo-l { font-size: 8pt; font-weight: 700; letter-spacing: .4px; }

    .totais { margin: 14px 0 0 auto; width: 46%; break-inside: avoid; }
    .totais .linha { display: flex; justify-content: space-between; padding: 5px 2px; border-bottom: 1px solid var(--regua); }
    .totais .linha span:first-child { color: var(--suave); }
    .totais .final { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; padding: 11px 14px; border-radius: 6px; background: var(--marca); color: #fff; }
    .totais .final span:first-child { font-size: 8.5pt; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; }
    .totais .final b { font-size: 16pt; font-variant-numeric: tabular-nums; }
    .totais .final.neg { background: var(--vermelho); }

    .nota { margin-top: 22px; padding-top: 10px; border-top: 1px solid var(--regua); font-size: 8pt; color: var(--suave); display: flex; justify-content: space-between; gap: 18px; break-inside: avoid; }
    .nota p { margin: 0; max-width: 70%; }
    .vazio { margin-top: 28px; padding: 22px; text-align: center; color: var(--suave); border: 1px dashed var(--regua); border-radius: 6px; }`;

  const p2 = (n) => String(n).padStart(2, '0');
  /** "01/12/2026 a 31/12/2026" (ou o ano inteiro em "Ano todo"). */
  function intervalo(mes, ano) {
    if (Number(mes) === 0) return `01/01/${ano} a 31/12/${ano}`;
    const ultimo = new Date(Number(ano), Number(mes), 0).getDate();
    return `01/${p2(mes)}/${ano} a ${ultimo}/${p2(mes)}/${ano}`;
  }
  const emitidoEm = (agora) => {
    const d = agora || new Date();
    return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} às ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };
  /** "2 CAFES" -> { qtd: 2, nome: "CAFES" }; "2X NUTELLA" -> { qtd: 2, nome: "NUTELLA" }; sem número -> qtd 1. */
  function separaQtd(produto) {
    const m = String(produto).match(/^(\d+)\s*[xX]?\s+(.+)$/);
    return m ? { qtd: Number(m[1]), nome: m[2] } : { qtd: 1, nome: String(produto) };
  }
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  function paginaExtrato(titulo, corpo) {
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${CSS_EXTRATO}</style></head><body>${corpo}</body></html>`;
  }
  function cabecalho(tipo, mes, ano) {
    return `<header class="cab"><div class="marca">${LOGO ? `<img class="logo" src="${LOGO}" alt="${esc(EMISSOR)}">` : `<div class="sigla">${esc(SIGLA)}</div>`}<div class="emissor">${esc(EMISSOR)}<small>Extrato emitido pelo Controle Financeiro</small></div></div>
      <div class="doc"><div class="tipo">${esc(tipo)}</div><div class="ref">${esc(Core.periodoLabel(mes, ano))}</div></div></header>`;
  }
  function meta(rotulo, nome, mes, ano, agora) {
    return `<div class="meta"><div><div class="rot">${esc(rotulo)}</div><div class="val destaque">${esc(nome)}</div></div>
      <div><div class="rot">Período</div><div class="val">${esc(intervalo(mes, ano))}</div></div>
      <div><div class="rot">Emissão</div><div class="val">${esc(emitidoEm(agora))}</div></div></div>`;
  }
  const nota = (texto) => `<div class="nota"><p>${texto}</p><span>${esc(EMISSOR)}</span></div>`;

  /** Vendas do período agrupadas por cliente: só as marcadas (ids), ou só as do cliente buscado, ou todas. */
  function vendasPorCliente(data, mes, ano, busca, ids) {
    const marcadas = Array.isArray(ids) && ids.length ? new Set(ids) : null;
    const q = marcadas ? '' : Core.norm(busca || '');
    const grupos = new Map();
    for (const v of Core.vendasDoPeriodo(data, mes, ano)) {
      if (marcadas && !marcadas.has(v.id)) continue;
      if (q && !Core.norm(v.cliente).includes(q)) continue;
      const k = Core.norm(v.cliente);
      if (!grupos.has(k)) grupos.set(k, { cliente: v.cliente, vendas: [] });
      grupos.get(k).vendas.push(v);
    }
    return [...grupos.values()].sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'));
  }

  /** Extrato de consumo por cliente (Planilha Principal): uma página por cliente, com o total a pagar. */
  function extratoClientesHTML(data, mes, ano, busca, agora, ids) {
    const grupos = vendasPorCliente(data, mes, ano, busca, ids);
    if (!grupos.length) {
      return paginaExtrato('Extrato de consumo', `<section class="extrato">${cabecalho('Extrato de consumo', mes, ano)}
        <div class="vazio">Nenhuma venda encontrada${busca ? ` para "${esc(busca)}"` : ''} neste período.</div></section>`);
    }
    const secoes = grupos.map((g) => {
      const total = g.vendas.reduce((a, v) => a + Core.totalVenda(v), 0);
      const itens = g.vendas.reduce((a, v) => a + v.itens.reduce((b, it) => b + separaQtd(it.produto).qtd, 0), 0);
      const linhas = g.vendas.map((v) => {
        const rows = v.itens.map((it, i) => {
          const p = separaQtd(it.produto);
          return `<tr class="${i === 0 ? 'venda-ini' : ''}"><td class="data">${i === 0 ? Core.fmtDate(v.data) : ''}</td><td>${esc(p.nome)}</td><td class="qtd">${p.qtd}</td><td class="num">${Core.fmtBRL(it.valor)}</td></tr>`;
        }).join('');
        const sub = v.itens.length > 1 ? `<tr class="sub"><td></td><td colspan="2">Total da compra</td><td class="num">${Core.fmtBRL(Core.totalVenda(v))}</td></tr>` : '';
        return rows + sub;
      }).join('');
      return `<section class="extrato">${cabecalho('Extrato de consumo', mes, ano)}
        ${meta('Cliente', g.cliente, mes, ano, agora)}
        <div class="resumo"><div><div class="rot">Compras no período</div><div class="val">${g.vendas.length}</div></div>
          <div><div class="rot">Itens</div><div class="val">${itens}</div></div>
          <div class="forte"><div class="rot">Total a pagar</div><div class="val">${Core.fmtBRL(total)}</div></div></div>
        <h2>Detalhamento das compras</h2>
        <table><thead><tr><th style="width:15%">Data</th><th>Produto</th><th style="width:9%;text-align:center">Qtd</th><th class="num" style="width:18%">Valor</th></tr></thead>
        <tbody>${linhas}</tbody></table>
        <div class="totais"><div class="linha"><span>Subtotal (${plural(g.vendas.length, 'compra', 'compras')})</span><span class="num">${Core.fmtBRL(total)}</span></div>
          <div class="final"><span>Total a pagar</span><b>${Core.fmtBRL(total)}</b></div></div>
        ${nota('Confira os itens acima. Em caso de dúvida sobre alguma compra, fale com a gente antes do pagamento. Este extrato é um resumo de consumo e não é documento fiscal.')}
      </section>`;
    }).join('');
    return paginaExtrato('Extrato de consumo', secoes);
  }

  /** Extrato de um estabelecimento no período: entradas, saídas e saldo. */
  function extratoEstabHTML(data, estabId, mes, ano, agora, ids) {
    const e = Core.findEstab(data, estabId);
    if (!e) throw new Error('Estabelecimento não encontrado.');
    const marcados = Array.isArray(ids) && ids.length ? new Set(ids) : null;
    const ls = Core.lancsDoPeriodo(data, e.id, mes, ano).filter((l) => !marcados || marcados.has(l.id));
    const t = Core.totais(ls);
    const cab = `${cabecalho('Extrato do estabelecimento', mes, ano)}${meta('Estabelecimento', e.nome, mes, ano, agora)}`;
    if (!ls.length) return paginaExtrato(`Extrato ${e.nome}`, `<section class="extrato">${cab}<div class="vazio">Nenhum lançamento neste período.</div></section>`);
    const linhas = ls.map((l) => {
      const ent = l.entrada > 0;
      return `<tr><td class="data">${Core.fmtDate(l.data)}</td><td><span class="tipo-l ${ent ? 'ent' : 'sai'}">${ent ? 'Entrada' : 'Saída'}</span></td><td>${esc(l.forma || '—')}</td>
        <td class="num ${ent ? 'ent' : 'sai'}">${ent ? '+ ' + Core.fmtBRL(l.entrada) : '− ' + Core.fmtBRL(l.saida)}</td></tr>`;
    }).join('');
    return paginaExtrato(`Extrato ${e.nome}`, `<section class="extrato">${cab}
      <div class="resumo"><div><div class="rot">Entradas</div><div class="val ent">${Core.fmtBRL(t.entrada)}</div></div>
        <div><div class="rot">Saídas</div><div class="val sai">${Core.fmtBRL(t.saida)}</div></div>
        <div class="forte"><div class="rot">Saldo do período</div><div class="val">${Core.fmtBRL(t.saldo)}</div></div></div>
      <h2>Movimentações</h2>
      <table><thead><tr><th style="width:15%">Data</th><th style="width:18%">Tipo</th><th>Forma de pagamento</th><th class="num" style="width:22%">Valor</th></tr></thead>
      <tbody>${linhas}</tbody></table>
      <div class="totais"><div class="linha"><span>Total de entradas</span><span class="num ent">${Core.fmtBRL(t.entrada)}</span></div>
        <div class="linha"><span>Total de saídas</span><span class="num sai">${Core.fmtBRL(t.saida)}</span></div>
        <div class="final ${t.saldo < 0 ? 'neg' : ''}"><span>Saldo do período</span><b>${Core.fmtBRL(t.saldo)}</b></div></div>
      ${nota(`${plural(ls.length, 'lançamento', 'lançamentos')} de ${esc(intervalo(mes, ano))}. Este extrato é um resumo das movimentações e não é documento fiscal.`)}
    </section>`);
  }

  return { extratoClientesHTML, extratoEstabHTML, vendasPorCliente };
});
