const { app, BrowserWindow, ipcMain, dialog, shell, Menu, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const ExcelJS = require('exceljs');
const Core = require('./renderer/core.js');
const { Store } = require('./store.js');
const { parseWorkbook, mergeInto, parsePrincipal, mergePrincipal } = require('./importer.js');
const { exportarExcel, exportarPrincipal, relatorioHTML, extratoClientesHTML, extratoEstabHTML, vendasPorCliente } = require('./exporter.js');
const { Auth } = require('./auth.js');
const { Lembrar } = require('./lembrar.js');
const { BackupExterno } = require('./backupExterno.js');
let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch (_) { /* sem atualizador */ }

const dataDir = process.env.CF_DATA_DIR || app.getPath('userData');
const store = new Store(dataDir);
const externo = new BackupExterno(dataDir, store);
let win = null;
const auth = new Auth(undefined, dataDir);
const lembrar = new Lembrar(dataDir, safeStorage);

// ---------- operações sobre os dados ----------
const OPS = {
  addEstab: (d, p) => Core.addEstab(d, p.nome),
  addEstabs: (d, p) => {
    let criados = 0;
    for (const nome of p.nomes || []) {
      if (!d.estabelecimentos.some((e) => Core.norm(e.nome) === Core.norm(nome))) { Core.addEstab(d, nome); criados++; }
    }
    return { criados };
  },
  renameEstab: (d, p) => Core.renameEstab(d, p.id, p.nome),
  removeEstab: (d, p) => Core.removeEstab(d, p.id),
  addLanc: (d, p) => Core.addLanc(d, p),
  updateLanc: (d, p) => Core.updateLanc(d, p.id, p),
  deleteLanc: (d, p) => Core.deleteLanc(d, p.id),
  addVenda: (d, p) => Core.addVenda(d, p),
  updateVenda: (d, p) => Core.updateVenda(d, p.id, p),
  deleteVenda: (d, p) => Core.deleteVenda(d, p.id),
};

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 980, minHeight: 640,
    title: 'Controle Financeiro',
    icon: path.join(__dirname, 'renderer', 'img', 'icon.png'),
    backgroundColor: '#2E1065',
    // barra de título própria (roxa); o Windows continua desenhando minimizar/maximizar/fechar
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#2E1065', symbolColor: '#FFFFFF', height: 36 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  // se por algum motivo o ready-to-show não vier, mostra assim mesmo (nunca fica aberto e invisível)
  const w = win;
  setTimeout(() => { if (!w.isDestroyed() && !w.isVisible()) w.show(); }, 4000);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => {
    win = null; auth.logout();
    // fechou a janela principal: fecha qualquer janela escondida que tenha sobrado (ex.: geração de PDF)
    // e encerra o programa de verdade, para ele não ficar preso no Gerenciador de Tarefas
    for (const outra of BrowserWindow.getAllWindows()) { try { outra.destroy(); } catch (_) { /* ignora */ } }
    if (process.platform !== 'darwin') app.quit();
  });
}

function pushAndSave(fn) {
  try {
    const result = fn(store.data);
    store.save();
    externo.agendar();
    return { ok: true, data: store.data, result };
  } catch (err) {
    store.reload(); // volta ao que está gravado no disco
    const msg = err && err.code ? 'Não foi possível salvar os dados no computador. Verifique se o disco não está cheio.' : err.message;
    return { ok: false, error: msg };
  }
}

// ---------- atualização automática ----------
// estado: dev | atualizado | verificando | baixando | pronta | erro
const upd = { estado: app.isPackaged ? 'atualizado' : 'dev', versao: null, pct: 0 };
// notas da versão (vêm no latest.yml): texto simples, uma novidade por linha, com "- " na frente
function lerNotas(i) {
  let t = i && i.releaseNotes;
  if (Array.isArray(t)) t = t.map((x) => (x && x.note) || '').join('\n');
  if (typeof t !== 'string') return [];
  return t.replace(/<br\s*\/?>|<\/(li|p|div|h\d)>/gi, '\n').replace(/<[^>]*>/g, '')
    .split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean).slice(0, 8).map((l) => l.slice(0, 220));
}
function enviarUpdate(patch) {
  Object.assign(upd, patch);
  if (win && !win.isDestroyed()) win.webContents.send('update:status', { ...upd, atual: app.getVersion() });
}
let checagemManual = false;   // só mostra "Verificando…" e erros quando ela mesma pediu
let ultimaChecagem = 0;
function verificarAtualizacao(manual = false) {
  if (!autoUpdater || !app.isPackaged) return Promise.resolve();
  if (upd.estado === 'baixando' || upd.estado === 'pronta') return Promise.resolve();
  const agora = Date.now();
  if (!manual && agora - ultimaChecagem < 30 * 1000) return Promise.resolve();
  ultimaChecagem = agora; checagemManual = manual;
  return autoUpdater.checkForUpdates().catch(() => { if (manual) enviarUpdate({ estado: 'erro' }); });
}
function iniciarAtualizador() {
  if (!autoUpdater || !app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;   // se ela só fechar o app, instala ao sair
  autoUpdater.on('checking-for-update', () => { if (checagemManual) enviarUpdate({ estado: 'verificando' }); });
  autoUpdater.on('update-available', (i) => enviarUpdate({ estado: 'baixando', versao: i.version, pct: 0, notas: lerNotas(i) }));
  autoUpdater.on('update-not-available', () => enviarUpdate({ estado: 'atualizado', versao: null, notas: [] }));
  autoUpdater.on('download-progress', (p) => enviarUpdate({ estado: 'baixando', pct: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (i) => enviarUpdate({ estado: 'pronta', versao: i.version, notas: lerNotas(i) }));
  autoUpdater.on('error', () => { if (checagemManual) enviarUpdate({ estado: 'erro' }); });
  // verifica logo ao abrir, a cada minuto e sempre que ela volta para a janela do sistema:
  // assim o aviso aparece poucos instantes depois de o Release ficar pronto no GitHub
  setTimeout(() => verificarAtualizacao(), 5000);
  setInterval(() => verificarAtualizacao(), 60 * 1000);
  if (win) win.on('focus', () => verificarAtualizacao());
}

function registrarIPC() {
  // login/logout são públicos; todo o resto só responde com o usuário logado
  ipcMain.handle('auth:status', () => ({ logado: auth.logado }));
  ipcMain.handle('auth:login', (_e, usuario, senha, guardar) => {
    const r = auth.login(usuario, senha);
    if (r.ok) { if (guardar) lembrar.salvar(usuario, senha); else lembrar.apagar(); }
    return r;
  });
  ipcMain.handle('auth:lembrado', () => lembrar.carregar());
  ipcMain.handle('auth:logout', () => { auth.logout(); return { ok: true }; });
  const protegido = (fn) => (e, ...args) => (auth.logado ? fn(e, ...args) : { ok: false, auth: true, error: 'Faça login para continuar.' });
  const handle = (canal, fn) => ipcMain.handle(canal, protegido(fn));

  handle('conta:get', () => ({ ok: true, usuario: auth.usuario() }));
  handle('conta:alterar', (_e, senhaAtual, novoUsuario, novaSenha) => {
    const r = auth.alterar(senhaAtual, novoUsuario, novaSenha);
    if (!r.ok) return r;
    if (lembrar.carregar()) lembrar.salvar(r.usuario, r.senhaNova || senhaAtual);   // se ela pediu para lembrar, guarda o acesso novo
    return { ok: true, usuario: r.usuario };
  });

  handle('state:get', () => ({ data: store.data, recovered: store.recovered, dataDir, version: app.getVersion() }));

  handle('op', (_e, name, payload) => {
    const fn = OPS[name];
    if (!fn) return { ok: false, error: 'Operação desconhecida.' };
    return pushAndSave((d) => fn(d, payload || {}));
  });

  handle('export:excel', async (_e, { mes, ano }) => {
    const label = Core.periodoLabel(mes, ano).replace(/ /g, '-');
    const r = await dialog.showSaveDialog(win, {
      title: 'Salvar planilha Excel',
      defaultPath: path.join(app.getPath('documents'), `Controle Financeiro - ${label}.xlsx`),
      filters: [{ name: 'Planilha Excel', extensions: ['xlsx'] }],
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    try { await exportarExcel(store.data, mes, ano, r.filePath); return { ok: true, path: r.filePath }; }
    catch (err) { return { ok: false, error: 'Não foi possível salvar o arquivo. Ele pode estar aberto no Excel; feche-o e tente de novo.' }; }
  });

  handle('principal:exportar', async (_e, { mes, ano }) => {
    const label = Core.periodoLabel(mes, ano).replace(/ /g, '-');
    const r = await dialog.showSaveDialog(win, {
      title: 'Salvar a Planilha Principal',
      defaultPath: path.join(app.getPath('documents'), `PLANILHA PRINCIPAL - ${label}.xlsx`),
      filters: [{ name: 'Planilha Excel', extensions: ['xlsx'] }],
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    try { await exportarPrincipal(store.data, mes, ano, r.filePath); return { ok: true, path: r.filePath }; }
    catch (err) { return { ok: false, error: 'Não foi possível salvar o arquivo. Ele pode estar aberto no Excel; feche-o e tente de novo.' }; }
  });

  handle('principal:importar', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Escolher a Planilha Principal para importar',
      defaultPath: app.getPath('documents'),
      filters: [{ name: 'Planilha Excel', extensions: ['xlsx'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    let parsed;
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(r.filePaths[0]);
      parsed = parsePrincipal(wb);
    } catch (err) {
      return { ok: false, error: 'Não consegui abrir essa planilha. Confira se é um arquivo .xlsx e se não está aberto em outro programa.' };
    }
    if (!parsed.achou) return { ok: false, error: 'Não encontrei as colunas da Planilha Principal (cliente, produto, valor e data).' };
    const res = pushAndSave((d) => mergePrincipal(d, parsed));
    return res.ok ? { ok: true, data: res.data, resumo: res.result } : res;
  });

  // nenhuma etapa do PDF pode ficar esperando para sempre (senão a janela invisível nunca fecha)
  const comLimite = (p, ms = 30000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado')), ms))]);
  // pergunta onde salvar e transforma o HTML em PDF (A4) numa janela invisível
  async function salvarPdf(titulo, nomeArquivo, gerarHtml) {
    const nomeSeguro = nomeArquivo.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
    const r = await dialog.showSaveDialog(win, {
      title: titulo,
      defaultPath: path.join(app.getPath('documents'), nomeSeguro),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    const tmp = path.join(os.tmpdir(), `cf-relatorio-${Date.now()}.html`);
    let hidden = null;
    try {
      fs.writeFileSync(tmp, gerarHtml(), 'utf8');
      hidden = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
      await comLimite(hidden.loadFile(tmp));
      const pdf = await comLimite(hidden.webContents.printToPDF({
        pageSize: 'A4', printBackground: true, displayHeaderFooter: true,
        headerTemplate: '<div></div>',
        // rodapé em todas as páginas: quem emitiu e a numeração
        footerTemplate: '<div style="width:100%;padding:0 15mm;font-family:Segoe UI,Arial,sans-serif;font-size:7.5pt;color:#6a6380;display:flex;justify-content:space-between"><span>Açaí da Gi · Controle Financeiro</span><span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>',
      }));
      fs.writeFileSync(r.filePath, pdf);
      return { ok: true, path: r.filePath };
    } catch (err) {
      return { ok: false, error: 'Não foi possível gerar o PDF. Se o arquivo estiver aberto, feche-o e tente de novo.' };
    } finally {
      if (hidden) hidden.destroy();
      try { fs.unlinkSync(tmp); } catch (_) { /* ignora */ }
    }
  }
  const rotulo = (mes, ano) => Core.periodoLabel(mes, ano).replace(/ /g, '-');

  handle('export:pdf', (_e, { mes, ano }) =>
    salvarPdf('Salvar relatório em PDF', `Controle Financeiro - ${rotulo(mes, ano)}.pdf`, () => relatorioHTML(store.data, mes, ano)));

  // extrato de consumo dos clientes da Planilha Principal (o da busca, ou todos do período)
  const soIds = (ids) => (Array.isArray(ids) ? ids.filter((x) => typeof x === 'string').slice(0, 5000) : []);
  // monta o extrato (o mesmo HTML serve para a prévia na tela e para o PDF)
  function extratoCliente({ mes, ano, busca, ids }) {
    const marcadas = soIds(ids);
    const grupos = vendasPorCliente(store.data, mes, ano, busca, marcadas);
    if (!grupos.length) return { erro: busca ? `Nenhuma venda de "${busca}" em ${Core.periodoLabel(mes, ano)}.` : `Nenhuma venda em ${Core.periodoLabel(mes, ano)}.` };
    const quem = grupos.length === 1 ? grupos[0].cliente : `${grupos.length} clientes`;
    return { quem, arquivo: `Extrato - ${quem} - ${rotulo(mes, ano)}.pdf`, html: () => extratoClientesHTML(store.data, mes, ano, busca, undefined, marcadas) };
  }
  function extratoEstab({ estabId, mes, ano, ids }) {
    const e = Core.findEstab(store.data, estabId);
    if (!e) return { erro: 'Estabelecimento não encontrado.' };
    return { quem: e.nome, arquivo: `Extrato - ${e.nome} - ${rotulo(mes, ano)}.pdf`, html: () => extratoEstabHTML(store.data, estabId, mes, ano, undefined, soIds(ids)) };
  }
  const previa = (x) => (x.erro ? { ok: false, error: x.erro } : { ok: true, html: x.html(), quem: x.quem, arquivo: x.arquivo });
  const baixar = (x) => (x.erro ? { ok: false, error: x.erro } : salvarPdf('Salvar extrato em PDF', x.arquivo, x.html));

  // extrato dos clientes da Planilha Principal (os marcados, o da busca, ou todos do período)
  handle('principal:previa', (_e, p) => previa(extratoCliente(p || {})));
  handle('principal:pdf', (_e, p) => baixar(extratoCliente(p || {})));
  // extrato de um estabelecimento no período
  handle('estab:previa', (_e, p) => previa(extratoEstab(p || {})));
  handle('estab:pdf', (_e, p) => baixar(extratoEstab(p || {})));

  handle('backup:save', async () => {
    const r = await dialog.showSaveDialog(win, {
      title: 'Salvar cópia de segurança',
      defaultPath: path.join(app.getPath('documents'), `Copia de seguranca - ${Core.todayISO()}.json`),
      filters: [{ name: 'Cópia de segurança', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    try { store.save(); fs.copyFileSync(store.file, r.filePath); return { ok: true, path: r.filePath }; }
    catch (err) { return { ok: false, error: 'Não foi possível salvar a cópia nesse local.' }; }
  });

  handle('backup:restore', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Escolher cópia de segurança',
      defaultPath: app.getPath('documents'),
      filters: [{ name: 'Cópia de segurança', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    let obj;
    try { obj = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); } catch (_) { obj = null; }
    if (!Core.validateData(obj)) return { ok: false, error: 'Esse arquivo não é uma cópia de segurança válida deste programa.' };
    Core.normalizeData(obj);
    const conf = await dialog.showMessageBox(win, {
      type: 'warning', buttons: ['Restaurar', 'Cancelar'], defaultId: 1, cancelId: 1,
      title: 'Restaurar cópia',
      message: 'Restaurar esta cópia?',
      detail: `Ela tem ${obj.estabelecimentos.length} estabelecimento(s) e ${obj.lancamentos.length} lançamento(s), mais ${obj.vendas.length} venda(s) da Planilha Principal. Os dados atuais serão substituídos (uma cópia deles é guardada antes, por segurança).`,
    });
    if (conf.response !== 0) return { ok: false, canceled: true };
    try { store.snapshot('restaurar'); store.replace(obj); externo.agendar(); return { ok: true, data: store.data }; }
    catch (err) { store.reload(); return { ok: false, error: 'Não foi possível restaurar a cópia.' }; }
  });

  handle('import:xlsx', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Escolher a planilha para importar',
      defaultPath: app.getPath('documents'),
      filters: [{ name: 'Planilha Excel', extensions: ['xlsx'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    let parsed; let principal;
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(r.filePaths[0]);
      parsed = parseWorkbook(wb);
      principal = parsePrincipal(wb);
    } catch (err) {
      return { ok: false, error: 'Não consegui abrir essa planilha. Confira se é um arquivo .xlsx e se não está aberto em outro programa.' };
    }
    if (!parsed.grupos.length && !principal.achou) return { ok: false, error: 'Não encontrei dados que o sistema reconheça nessa planilha (lançamentos com Data, Entrada e Saída, ou a Planilha Principal com cliente, produto, valor e data).' };
    const res = pushAndSave((d) => ({
      lanc: parsed.grupos.length ? mergeInto(d, parsed) : null,
      principal: principal.achou ? mergePrincipal(d, principal) : null,
    }));
    return res.ok ? { ok: true, data: res.data, resumo: res.result.lanc, principal: res.result.principal } : res;
  });

  handle('update:status', () => ({ ok: true, ...upd, atual: app.getVersion() }));
  handle('update:check', async () => { await verificarAtualizacao(true); return { ok: true, ...upd, atual: app.getVersion() }; });
  handle('update:install', () => {
    if (upd.estado !== 'pronta' || !autoUpdater) return { ok: false, error: 'Nenhuma atualização pronta para instalar.' };
    setImmediate(() => autoUpdater.quitAndInstall(true, true)); // silencioso e reabre o app
    return { ok: true };
  });

  // backup automático em pasta escolhida (Google Drive, OneDrive, pen drive...)
  handle('backup:status', () => ({ ok: true, ...externo.status() }));
  handle('backup:escolher', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Escolha a pasta do backup automático', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    const res = externo.definirPasta(r.filePaths[0]);
    return res.ok ? { ok: true, ...externo.status() } : res;
  });
  handle('backup:agora', () => { const r = externo.executar(); return r.ok ? { ok: true, ...externo.status() } : { ...r, ...externo.status(), ok: false }; });
  handle('backup:remover', () => { externo.remover(); return { ok: true, ...externo.status() }; });

  handle('shell:showInFolder', (_e, p) => { if (typeof p === 'string') shell.showItemInFolder(p); });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // clicou no ícone com o programa já aberto: traz a janela para frente; se ela não existir mais, abre de novo
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) { createWindow(); return; }
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    store.load();
    try { store.dailyBackup(); } catch (_) { /* cópia automática é um extra */ }
    try { externo.executar(); } catch (_) { /* backup em pasta externa é um extra */ }
    registrarIPC();
    createWindow();
    iniciarAtualizador();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('before-quit', () => { try { externo.finalizar(); } catch (_) { /* ignora */ } });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
