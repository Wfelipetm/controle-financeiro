/* Extratos para enviar a quem vai pagar: clientes da Planilha Principal e estabelecimentos.
 * Gera o HTML que vira PDF. Roda no processo principal e também na prévia do navegador. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./renderer/core.js'));
  else root.Extrato = factory(root.Core);
})(typeof self !== 'undefined' ? self : this, function (Core) {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- extratos em PDF para enviar a quem vai pagar ----------
  const EMISSOR = 'Açaí Giselle';
  const CSS_EXTRATO = `
    @page { size: A4; margin: 14mm; }
  @media screen { body { padding: 14mm; } }
    body { font-family: Arial, Helvetica, sans-serif; color: #222; font-size: 11pt; margin: 0; }
    .extrato + .extrato { break-before: page; }
    .topo { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #5B21B6; padding-bottom: 8px; }
    .topo .emissor { font-size: 16pt; font-weight: bold; color: #5B21B6; }
    .topo .doc { text-align: right; color: #555; font-size: 10pt; }
    .topo .doc b { display: block; color: #222; font-size: 13pt; }
    .quem { margin: 14px 0 6px; padding: 10px 14px; background: #EDE4FB; border-radius: 6px; }
    .quem .rot { font-size: 9pt; color: #5B21B6; text-transform: uppercase; letter-spacing: .5px; }
    .quem .nome { font-size: 15pt; font-weight: bold; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th { background: #5B21B6; color: #fff; padding: 7px 8px; text-align: left; font-size: 10pt; }
    td { padding: 6px 8px; border-bottom: 1px solid #ddd; vertical-align: top; }
    tr { break-inside: avoid; }
    td.n, th.n { text-align: right; white-space: nowrap; }
    .itens div { line-height: 1.45; }
    .itens span { color: #555; }
    tr.tot td { font-weight: bold; background: #EDE4FB; border-bottom: none; }
    .pagar { margin-top: 14px; display: flex; justify-content: flex-end; }
    .pagar div { border: 2px solid #5B21B6; border-radius: 8px; padding: 10px 18px; text-align: right; }
    .pagar span { display: block; font-size: 10pt; color: #5B21B6; text-transform: uppercase; letter-spacing: .5px; }
    .pagar b { font-size: 18pt; }
    .neg { color: #C62828; }
    .vazio { margin-top: 30px; text-align: center; color: #777; }
    .foot { margin-top: 18px; font-size: 9pt; color: #777; }`;

  function paginaExtrato(titulo, corpo) {
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${CSS_EXTRATO}</style></head><body>${corpo}</body></html>`;
  }
  function topoExtrato(titulo, mes, ano, gerado) {
    return `<div class="topo"><div class="emissor">${esc(EMISSOR)}</div><div class="doc"><b>${esc(titulo)}</b>Período: ${esc(Core.periodoLabel(mes, ano))}<br>Emitido em ${esc(gerado)}</div></div>`;
  }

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
    const gerado = (agora || new Date()).toLocaleString('pt-BR');
    const grupos = vendasPorCliente(data, mes, ano, busca, ids);
    if (!grupos.length) {
      return paginaExtrato('Extrato de consumo', `${topoExtrato('Extrato de consumo', mes, ano, gerado)}<div class="vazio">Nenhuma venda encontrada${busca ? ` para "${esc(busca)}"` : ''} neste período.</div>`);
    }
    const secoes = grupos.map((g) => {
      const total = g.vendas.reduce((a, v) => a + Core.totalVenda(v), 0);
      const linhas = g.vendas.map((v) => `<tr><td>${Core.fmtDate(v.data)}</td>
        <td class="itens">${v.itens.map((it) => `<div>${esc(it.produto)} <span>${Core.fmtBRL(it.valor)}</span></div>`).join('')}</td>
        <td class="n">${Core.fmtBRL(Core.totalVenda(v))}</td></tr>`).join('');
      return `<section class="extrato">${topoExtrato('Extrato de consumo', mes, ano, gerado)}
        <div class="quem"><div class="rot">Cliente</div><div class="nome">${esc(g.cliente)}</div></div>
        <table><thead><tr><th style="width:18%">Data</th><th>Produtos</th><th class="n" style="width:20%">Valor</th></tr></thead>
        <tbody>${linhas}<tr class="tot"><td>${g.vendas.length} compra${g.vendas.length === 1 ? '' : 's'}</td><td></td><td class="n">${Core.fmtBRL(total)}</td></tr></tbody></table>
        <div class="pagar"><div><span>Total a pagar</span><b>${Core.fmtBRL(total)}</b></div></div></section>`;
    }).join('');
    return paginaExtrato('Extrato de consumo', secoes);
  }

  /** Extrato de um estabelecimento no período: entradas, saídas e saldo. */
  function extratoEstabHTML(data, estabId, mes, ano, agora, ids) {
    const e = Core.findEstab(data, estabId);
    if (!e) throw new Error('Estabelecimento não encontrado.');
    const gerado = (agora || new Date()).toLocaleString('pt-BR');
    const marcados = Array.isArray(ids) && ids.length ? new Set(ids) : null;
    const ls = Core.lancsDoPeriodo(data, e.id, mes, ano).filter((l) => !marcados || marcados.has(l.id));
    const t = Core.totais(ls);
    const cls = (v) => (v < 0 ? 'neg' : '');
    const corpo = ls.length
      ? `<table><thead><tr><th>Data</th><th class="n">Entrada</th><th class="n">Saída</th><th>Forma de pagamento</th></tr></thead>
        <tbody>${ls.map((l) => `<tr><td>${Core.fmtDate(l.data)}</td><td class="n">${l.entrada ? Core.fmtBRL(l.entrada) : ''}</td><td class="n">${l.saida ? Core.fmtBRL(l.saida) : ''}</td><td>${esc(l.forma)}</td></tr>`).join('')}<tr class="tot"><td>Total</td><td class="n">${Core.fmtBRL(t.entrada)}</td><td class="n">${Core.fmtBRL(t.saida)}</td><td></td></tr></tbody></table>
        <div class="pagar"><div><span>Saldo do período</span><b class="${cls(t.saldo)}">${Core.fmtBRL(t.saldo)}</b></div></div>`
      : '<div class="vazio">Nenhum lançamento neste período.</div>';
    return paginaExtrato(`Extrato ${e.nome}`, `<section class="extrato">${topoExtrato('Extrato do estabelecimento', mes, ano, gerado)}
      <div class="quem"><div class="rot">Estabelecimento</div><div class="nome">${esc(e.nome)}</div></div>${corpo}</section>`);
  }

  return { extratoClientesHTML, extratoEstabHTML, vendasPorCliente };
});
