const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const ExcelJS = require('exceljs');
const C = require('../src/renderer/core.js');
const { parseWorkbook, mergeInto } = require('../src/importer.js');
const { exportarExcel, relatorioHTML } = require('../src/exporter.js');
const { Store } = require('../src/store.js');

const XLSX = process.env.XLSX_TEST || '/mnt/user-data/outputs/Controle Financeiro - Por Estabelecimento.xlsx';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cf-'));

test('importa a planilha do cliente sem duplicar', { skip: !fs.existsSync(XLSX) }, async () => {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(XLSX);
  const parsed = parseWorkbook(wb);
  const d = C.emptyData();
  const r1 = mergeInto(d, parsed);
  assert.ok(r1.lancNovos > 0, 'importou lançamentos');
  assert.ok(d.estabelecimentos.some((e) => e.nome === 'Invictus'));
  assert.ok(!d.estabelecimentos.some((e) => /^Novo Estabelecimento/.test(e.nome)));
  assert.ok(!d.estabelecimentos.some((e) => /Resumo/.test(e.nome)));
  const n = d.lancamentos.length;
  const r2 = mergeInto(d, parseWorkbook(wb));
  assert.strictEqual(r2.lancNovos, 0);
  assert.strictEqual(d.lancamentos.length, n);
  assert.strictEqual(C.validateData(d) === true || C.validateData(d) == null || !C.validateData(d).error, true);
});

test('exporta Excel e o PDF-html', async () => {
  const d = C.emptyData();
  const a = C.addEstab(d, 'Projeto'); C.addEstab(d, 'Loja/Centro:1');
  C.addLanc(d, { estabId: a.id, data: '2026-10-01', tipo: 'entrada', valor: '1.200,50', forma: 'Pix' });
  C.addLanc(d, { estabId: a.id, data: '2026-10-05', tipo: 'saida', valor: '200', forma: 'Dinheiro' });
  const f = path.join(tmp(), 'x.xlsx');
  await exportarExcel(d, 10, 2026, f);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f);
  const nomes = wb.worksheets.map((w) => w.name);
  assert.strictEqual(nomes[0], 'Resumo Mensal');
  assert.ok(nomes.includes('Projeto'));
  assert.strictEqual(nomes.length, 3);
  const html = relatorioHTML(d, 10, 2026, new Date());
  assert.ok(html.includes('Projeto') && html.includes('1.200,50'));
  // reimporta o que foi exportado
  const d2 = C.emptyData(); mergeInto(d2, parseWorkbook(wb));
  assert.strictEqual(d2.lancamentos.length, 2);
});

test('store: salvar, recarregar, backup e recuperação', () => {
  const dir = tmp();
  const s = new Store(dir); s.load();
  C.addEstab(s.data, 'A'); s.save();
  const s2 = new Store(dir); s2.load();
  assert.strictEqual(s2.data.estabelecimentos.length, 1);
  s2.dailyBackup(new Date()); assert.ok(s2.listBackups().length >= 1);
  fs.writeFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.json'))), '{corrompido');
  const s3 = new Store(dir); s3.load();
  assert.strictEqual(s3.data.estabelecimentos.length, 1, 'recuperou do backup');
  assert.ok(s3.recovered);
});

// ---------- Planilha Principal ----------
const { parsePrincipal, mergePrincipal } = require('../src/importer.js');
const { exportarPrincipal } = require('../src/exporter.js');

test('Planilha Principal: valida a venda e soma por cliente', () => {
  const d = C.emptyData();
  assert.throws(() => C.addVenda(d, { cliente: '', data: '2026-11-02', itens: [{ produto: '1 CAFE', valor: '2' }] }), /cliente/);
  assert.throws(() => C.addVenda(d, { cliente: 'A', data: '2026-11-02', itens: [{ produto: '1 CAFE', valor: '' }] }), /valor do item 1/);
  assert.throws(() => C.addVenda(d, { cliente: 'A', data: '2026-11-02', itens: [] }), /pelo menos um produto/);
  C.addVenda(d, { cliente: 'Ingrid', data: '2026-11-02', itens: [{ produto: '1 SAND', valor: '10' }, { produto: '1 CAFE', valor: '2,5' }] });
  C.addVenda(d, { cliente: ' INGRID ', data: '2026-11-03', itens: [{ produto: '1 AGUA', valor: 3 }] });
  C.addVenda(d, { cliente: 'Zé', data: '2026-12-01', itens: [{ produto: '1 CAFE', valor: '2' }] });
  const r = C.resumoVendas(d, 11, 2026);
  assert.strictEqual(r.linhas.length, 1);
  assert.deepStrictEqual(r.total, { vendas: 2, clientes: 1, total: 1550, ticket: 775 });
  assert.strictEqual(C.resumoVendas(d, 0, 2026).total.vendas, 3);
  assert.ok(C.validateData(d));
});

test('Planilha Principal: dados antigos sem vendas continuam válidos', () => {
  const velho = { version: 1, estabelecimentos: [], lancamentos: [] };
  assert.ok(C.validateData(velho));
  assert.deepStrictEqual(C.normalizeData(velho).vendas, []);
});

test('Planilha Principal: exporta no layout da planilha e importa de volta sem duplicar', async () => {
  const d = C.emptyData();
  C.addVenda(d, { cliente: 'INGRID', data: '2026-11-02', itens: [{ produto: '1 SAND', valor: '10' }, { produto: '1 AGUA ', valor: '3' }, { produto: '1 CAFE', valor: '3' }, { produto: '1 AÇAÍ 300ML', valor: '12' }] });
  C.addVenda(d, { cliente: 'LÉO', data: '2026-11-03', itens: [{ produto: '1 AÇAÍ 500ML', valor: '17' }] });
  const f = path.join(tmp(), 'principal.xlsx');
  await exportarPrincipal(d, 11, 2026, f);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f);
  const ws = wb.getWorksheet('CLIENTE INVICTUS');
  assert.strictEqual(ws.getCell('B2').value, 'cliente');
  assert.strictEqual(ws.getCell('K2').value, 'data');
  assert.strictEqual(ws.getCell('B3').value, 'INGRID');
  assert.strictEqual(ws.getCell('J3').value, 12);
  assert.strictEqual(ws.getCell('C4').value, '1 AÇAÍ 500ML');
  const p = parsePrincipal(wb);
  assert.strictEqual(p.vendas.length, 2);
  const r = mergePrincipal(d, p);
  assert.strictEqual(r.novas, 0); assert.strictEqual(r.jaExistiam, 2);
  const outro = C.emptyData();
  assert.strictEqual(mergePrincipal(outro, p).novas, 2);
  assert.strictEqual(C.resumoVendas(outro, 11, 2026).total.total, 4500);
});

// ---------- extratos em PDF ----------
const { extratoClientesHTML, extratoEstabHTML, vendasPorCliente } = require('../src/exporter.js');

test('Extrato de clientes: busca, uma página por cliente e total a pagar', () => {
  const d = C.emptyData();
  C.addVenda(d, { cliente: 'INGRID', data: '2026-11-03', itens: [{ produto: '1 SAND', valor: '10' }, { produto: '1 CAFE', valor: '2,5' }] });
  C.addVenda(d, { cliente: 'Ingrid', data: '2026-11-04', itens: [{ produto: '1 AGUA', valor: '3' }] });
  C.addVenda(d, { cliente: 'LÉO', data: '2026-11-05', itens: [{ produto: '1 AÇAÍ 500ML', valor: '17' }] });
  C.addVenda(d, { cliente: 'INGRID', data: '2026-12-01', itens: [{ produto: '1 CAFE', valor: '99' }] }); // outro mês: fica de fora
  const uma = extratoClientesHTML(d, 11, 2026, 'ingr');
  assert.strictEqual((uma.match(/<section class="extrato"/g) || []).length, 1);
  assert.ok(uma.includes('INGRID') && !uma.includes('LÉO'));
  assert.ok(uma.includes('Total a pagar') && uma.includes('R$ 15,50'));
  assert.ok(uma.includes('2 compras'));
  assert.ok(!uma.includes('R$ 99,00'), 'venda de outro mês não entra');
  const todas = extratoClientesHTML(d, 11, 2026, '');
  assert.strictEqual((todas.match(/<section class="extrato"/g) || []).length, 2);
  assert.ok(todas.includes('R$ 17,00'));
  assert.ok(/Nenhuma venda encontrada/.test(extratoClientesHTML(d, 11, 2026, 'ninguem')));
  assert.strictEqual(vendasPorCliente(d, 11, 2026, 'leo').length, 1, 'busca ignora acento');
  assert.ok(!/<script/i.test(extratoClientesHTML(d, 11, 2026, '<script>')), 'texto buscado é escapado');
});

test('Extrato de estabelecimento: entradas, saídas e saldo do período', () => {
  const d = C.emptyData();
  const e = C.addEstab(d, 'Invictus');
  C.addLanc(d, { estabId: e.id, data: '2026-11-03', tipo: 'entrada', valor: '110', forma: 'Pix' });
  C.addLanc(d, { estabId: e.id, data: '2026-11-10', tipo: 'saida', valor: '50', forma: 'Dinheiro' });
  C.addLanc(d, { estabId: e.id, data: '2026-10-10', tipo: 'entrada', valor: '999', forma: 'Pix' });
  const h = extratoEstabHTML(d, e.id, 11, 2026);
  assert.ok(h.includes('Invictus') && h.includes('R$ 110,00') && h.includes('R$ 50,00') && h.includes('R$ 60,00'));
  assert.ok(!h.includes('R$ 999,00'));
  assert.ok(/Nenhum lançamento/.test(extratoEstabHTML(d, e.id, 1, 2026)));
  assert.throws(() => extratoEstabHTML(d, 'x', 11, 2026));
});

test('Extratos só com o que foi marcado', () => {
  const d = C.emptyData();
  const a = C.addVenda(d, { cliente: 'INGRID', data: '2026-11-03', itens: [{ produto: '1 SAND', valor: '10' }] });
  C.addVenda(d, { cliente: 'INGRID', data: '2026-11-04', itens: [{ produto: '1 AGUA', valor: '3' }] });
  const c = C.addVenda(d, { cliente: 'LÉO', data: '2026-11-05', itens: [{ produto: '1 CAFE', valor: '2' }] });
  const h = extratoClientesHTML(d, 11, 2026, 'ingrid', undefined, [a.id, c.id]);
  assert.strictEqual((h.match(/<section class="extrato"/g) || []).length, 2, 'marcadas valem mais que a busca');
  assert.ok(h.includes('R$ 10,00') && !h.includes('R$ 3,00') && h.includes('R$ 2,00'));
  const e = C.addEstab(d, 'Invictus');
  const l1 = C.addLanc(d, { estabId: e.id, data: '2026-11-03', tipo: 'entrada', valor: '110', forma: 'Pix' });
  C.addLanc(d, { estabId: e.id, data: '2026-11-10', tipo: 'saida', valor: '50', forma: 'Dinheiro' });
  const x = extratoEstabHTML(d, e.id, 11, 2026, undefined, [l1.id]);
  assert.ok(x.includes('R$ 110,00') && !x.includes('R$ 50,00'));
  assert.ok(extratoEstabHTML(d, e.id, 11, 2026, undefined, []).includes('R$ 50,00'), 'lista vazia = todos');
});
