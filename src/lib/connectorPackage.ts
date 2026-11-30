// MHMIXX CONNECT v0.0.11 — Conector Local Windows (whatsapp-web.js)
// v0.0.11: whatsapp-web.js atualizado para ^1.34.8 (>= 1.33.3) — a biblioteca
//  resolve o LID do destinatário ANTES de enviar, corrigindo o erro
//  "No LID for user" para contatos com quem o remetente nunca conversou
//  (caso real: ANDRE +5545991119445, número válido e com WhatsApp ativo).
//  Nenhuma API usada pelo conector mudou (Client, LocalAuth, eventos
//  qr/ready/message_ack, sendMessage). O puppeteer transitivo mais novo
//  continua gravando o Chrome em %USERPROFILE%\.cache\puppeteer\chrome\win64-*
//  — o mesmo padrão que findChromeExecutable e o Instalar.bat já localizam.
// v0.0.10: a chave de integração passa a viajar em TRÊS vias simultâneas em
//  TODA chamada ao servidor — header X-Integration-Key (como antes), query
//  string integration_key (GET) e campo integration_key do corpo JSON (POST).
//  Motivo: o log do servidor registrava 401 "chave ausente" mesmo com o
//  conector carregando a chave de 64 caracteres do config.json — forte indício
//  de que algo no trajeto até o Skip Cloud remove o header personalizado; com
//  a chave também no corpo/URL, a autenticação não depende mais do header.
// v0.0.9: Iniciar.bat encerra qualquer conector antigo em execução antes de
//  subir o novo (PowerShell matando todo node.exe cuja linha de comando
//  contenha "<pasta do conector>...\index.js") — o processo FANTASMA de versões
//  antigas (que enviavam a chave de jeito diferente) continuava batendo 401 no
//  servidor mesmo depois de o usuário extrair o pacote novo. Parar.bat passa a
//  usar a MESMA rotina: encerra TODOS os node.exe do conector, inclusive os
//  rodando em segundo plano sem janela (o filtro por WINDOWTITLE não os via).
// v0.0.8: o pacote passa a incluir AutoInicio.bat e RemoverAutoInicio.bat —
//  inicialização automática do conector ao ligar o Windows via chave Run do
//  registro do usuário (HKCU\Software\Microsoft\Windows\CurrentVersion\Run),
//  apontando para o Iniciar.bat da pasta do conector — com remoção dedicada.
// v0.0.7: o npm install do pacote FALHAVA em Windows sem Visual Studio com
//  node-gyp ("gyp ERR! find VS ... missing any VC++ toolset") compilando o
//  módulo nativo "canvas". Causa raiz: "qrcode": "^0.2.7" (pacote de 2012)
//  depende LITERALMENTE de "canvas >= 0.4.3 <=1.0.4" (nativo). Subiu para
//  qrcode ^1.5.4 (JavaScript puro: pngjs/yargs/dijkstrajs — toDataURL gera o
//  PNG sem canvas). REGRA NOVA: NENHUMA dependência do pacote pode ser nativa
//  ou exigir node-gyp — varredura automática em teste + validador (ver abaixo).
// Conteúdo dos arquivos do pacote ZIP que o administrador baixa na tela Integrações.
// Tudo em português. O conector roda no Windows 10, não abre portas no roteador e
// não interfere no SIC/SQL Server/IIS: apenas faz HTTPS de saída para o servidor.
//
// Regras de geração (correção do bug de parse no cmd.exe do Windows):
//  - Todo arquivo de texto do pacote sai com quebras de linha CRLF ("\r\n")
//    EXPLÍCITAS, montadas linha a linha ou normalizadas por helper. O cmd.exe
//    interpreta linha terminada só em LF como comando corrompido ("'tlocal' não
//    é reconhecido", "'ho' não é reconhecido", etc.) — era exatamente o bug.
//  - Os .bat são 100% ASCII: sem acento, sem cedilha, sem BOM e sem UTF-8.
//    (O "chcp 65001" no topo só afeta o texto exibido DEPOIS dele; o parse do
//    comando acontece antes — por isso o texto dos .bat não tem acento algum.)
//  - Os .bat NÃO usam NENHUM bloco entre parênteses (if/for multilinha), nem
//    parênteses em linhas de echo — um ")" em texto dentro de um bloco fecha o
//    bloco antecipadamente e o cmd imprime ". foi inesperado neste momento."
//    (bug reportado na instalação). Todo o fluxo usa goto/rotulos. Todo .bat
//    grava log (instalacao.log / conector.log / parar.log / inicio-automatico.log)
//    e SEMPRE termina com mensagem clara (sucesso ou erro) seguida de pause.
//  - Nenhum % desprotegido: nos .bat as variáveis usam a sintaxe %VAR% apenas
//    onde é intencional; dentro dos literais TS em aspas simples não há
//    interpolação acidental de template (${...}) nem aspas soltas.

export interface ConnectorFile {
  name: string
  content: string
}

/**
 * Reconhece um hash SHA-256 (64 dígitos hexadecimais minúsculos) — o ÚNICO
 * formato que o backend guarda no campo integration_key do banco. A chave PURA
 * gerada pelo endpoint /key é $security.randomString(64): alfanumérica maiúscula
 * e minúscula — a probabilidade de uma chave pura de 64 caracteres cair inteira
 * em [0-9a-f] é desprezível (26^-64 de ordem de grandeza), então um valor assim
 * só pode ser o hash do banco. Embutir o hash no config.json faz o heartbeat
 * falhar com 401 — por isso o download RECUSA esse formato (defesa em
 * profundidade: nem um estado dessincronizado da tela consegue gerar o pacote
 * com o hash).
 */
export function isStoredHash(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value)
}

/** Junta as linhas com CRLF explícito e garante CRLF no final do arquivo. */
function toCrlf(lines: string[]): string {
  return lines.join('\r\n') + '\r\n'
}

/** Normaliza quebras de um bloco de template literal para CRLF (sem BOM). */
function toCrlfText(text: string): string {
  const body = text.replace(/^\r?\n/, '').replace(/\r?\n/g, '\r\n')
  return body.endsWith('\r\n') ? body : body + '\r\n'
}

/**
 * Garantia de integridade do pacote (roda a cada download):
 *  - .bat precisam ser 100% ASCII visível + CRLF;
 *  - .bat não podem ter parêntese em linha de ECHO — a única fonte real do
 *    ". foi inesperado neste momento." é um ")" em TEXTO de echo dentro de um
 *    bloco if/for (fecha o bloco antecipadamente). Como este pacote não usa
 *    nenhum bloco (fluxo 100% goto/rótulos), nenhum echo precisa de parêntese;
 *  - .bat não podem abrir/fechar bloco multilinha (nenhuma linha termina em
 *    "(" abrindo bloco ou começa com ")");
 *  - nenhum arquivo pode ter LF que não venha precedido de CR.
 * Parênteses em linhas NÃO-echo são legítimos e obrigatórios: o cmd.exe exige
 * parênteses na sintaxe do `for /f ... in ('comando')` e o PowerShell do
 * Configurar-Inicio-Automatico.bat usa (New-Object -ComObject ...). A regra
 * anterior de "nenhum parêntese em NENHUMA linha" impedia o próprio gerador de
 * produzir o pacote — todo download falhava em silêncio (bug corrigido).
 * Se algo regredir, o erro é lançado ANTES de gerar o ZIP e a tela Integrações
 * exibe a mensagem em português — nunca falha silenciosa.
 */
function assertPackageFile(name: string, content: string): void {
  // Remove todos os CRLF válidos: o que sobrar de CR ou LF é quebra órfã.
  if (/[\r\n]/.test(content.replace(/\r\n/g, ''))) {
    throw new Error(`Arquivo ${name} do pacote do conector saiu com quebra LF sem CR.`)
  }
  if (name.toLowerCase().endsWith('.bat')) {
    // ASCII visível: imprime de 0x20 a 0x7E (espaço a ~), além de CR e LF.
    if (/[^\x20-\x7E\r\n]/.test(content)) {
      throw new Error(`Arquivo ${name} do pacote do conector saiu com caracteres não-ASCII.`)
    }
    if (content.charCodeAt(0) === 0xfeff) {
      throw new Error(`Arquivo ${name} do pacote do conector saiu com BOM.`)
    }
    for (const rawLine of content.split('\r\n')) {
      const line = rawLine.trim()
      // a) Parêntese em texto de echo é a fonte do bug do cmd.exe.
      if (/^@?echo\b/i.test(line) && /[()]/.test(line)) {
        throw new Error(
          `Arquivo ${name} do pacote do conector tem parêntese em linha de echo: "${line}".`,
        )
      }
      // b) Nenhuma linha pode abrir/fechar bloco multilinha (fluxo goto/rótulos).
      if (/\(\s*$/.test(line) || /^\s*\)/.test(line)) {
        throw new Error(
          `Arquivo ${name} do pacote do conector usa bloco multilinha entre parênteses: "${line}".`,
        )
      }
    }
  }
}

// ---------------------------------------------------------------------------
// index.js — o conector em si (Node + whatsapp-web.js)
// ---------------------------------------------------------------------------

function buildIndexJs(url: string): string {
  return toCrlfText(`/**
 * MHMIXX CONNECT — Conector Local Windows para WhatsApp (whatsapp-web.js)
 * v0.0.11
 *
 * v0.0.11: whatsapp-web.js atualizado para ^1.34.8 (>= 1.33.3), que resolve
 *  o LID do destinatário antes de enviar — corrige o erro "No LID for user"
 *  do WhatsApp para contatos com quem o remetente nunca conversou (caso real:
 *  ANDRE +5545991119445, número válido e com WhatsApp ativo). Nenhuma
 *  assinatura usada aqui mudou: Client, LocalAuth, eventos qr/ready/
 *  authenticated/disconnected/message_ack e sendMessage são os mesmos; o
 *  Chrome segue sendo localizado no cache win64-* (findChromeExecutable)
 *  com fallback no Edge instalado.
 *
 * v0.0.10 (mantido na v0.0.11): a chave de integração vai em TRÊS vias em TODA
 *  chamada — header X-Integration-Key, query string "integration_key" (GET) e
 *  campo "integration_key" do corpo JSON (POST). O servidor registrava 401
 *  "chave ausente" mesmo com a chave carregada do config.json: algo no trajeto
 *  até a nuvem remove o header personalizado — com a chave também no corpo/URL,
 *  a autenticação deixa de depender dele (redundância de propósito).
 *
 * v0.0.9: o Iniciar.bat encerra qualquer conector antigo em execução antes
 *  de subir o novo (PowerShell: todo node.exe cuja linha de comando contenha
 *  "<pasta do conector>index.js" é finalizado). O Parar.bat usa a mesma
 *  rotina — encerra TODOS os processos node do conector, inclusive os em
 *  segundo plano sem janela (que o filtro por WINDOWTITLE nunca viu).
 *
 * v0.0.8: o pacote passa a trazer AutoInicio.bat (registra o conector para
 *  iniciar sozinho quando o Windows ligar, via chave Run do registro do
 *  usuário) e RemoverAutoInicio.bat (remove a entrada e confirma).
 *
 * v0.0.7: dependências 100% JavaScript puro — o Instalar.bat NÃO exige
 *  compilador C++/Visual Studio. O pacote "qrcode" subiu da v0.2.7 (2012,
 *  que puxava o módulo NATIVO "canvas" via node-gyp) para ^1.5.4, que gera
 *  o PNG do QR Code em JavaScript puro (pngjs).
 *
 * v0.0.6: o QR Code sai como IMAGEM no NAVEGADOR — gravamos qrcode.html com o
 *  PNG embutido em base64 e abrimos com "start qrcode.html" (navegador padrão
 *  do Windows). O stdout do terminal É o conector.log, por isso os blocos
 *  ASCII do qrcode-terminal (que estragavam o log) saíram de vez. A cada novo
 *  evento qr (o WhatsApp renova o QR ~a cada 60s) o qrcode.html é regravado e
 *  a página se atualiza sozinha (meta refresh).
 *
 * v0.0.5: o chrome.exe é LOCALIZADO de forma explícita no cache do Puppeteer
 *  (findChromeExecutable: percorre %USERPROFILE%.cachepuppeteerchromewin64-*
 *  e escolhe o executável mais recente) e passado no executablePath do
 *  puppeteer.launch. O puppeteer procura uma versão FIXA (ex.: 146.0.7680.31):
 *  se o download instalar outra versão, o launch falha com "Could not find
 *  Chrome" mesmo depois de "Chrome baixado com sucesso" — por isso o caminho
 *  exato encontrado é logado ("Chrome encontrado em: <caminho>") e usado.
 *  Se o cache estiver vazio, o Microsoft Edge instalado (msedge.exe) é aceito
 *  como fallback antes de qualquer download novo do Chrome.
 *
 * Fluxo:
 *  1. Abre o QR Code no navegador (janela com imagem) para vincular o WhatsApp
 *     (sessão persistente LocalAuth).
 *  2. A cada minuto consulta a fila pendente no servidor (com chave de integração).
 *  3. Reserva atomicamente cada mensagem, envia via WhatsApp e registra o resultado
 *     de volta (Enviado/Entregue apenas com ack real da biblioteca).
 *  4. Envia heartbeat a cada 60s com o status da conexão.
 *
 * Segurança:
 *  - Envio EXCLUSIVAMENTE aos contatos autorizados que vierem da fila do servidor.
 *  - Apenas uma instância em execução (lock em arquivo).
 *  - Credenciais ficam em config.json e .wwebjs_auth (criados localmente, fora do pacote).
 *  - Nenhuma porta é aberta: todo tráfego é HTTPS de saída.
 */

const fs = require('fs')
const path = require('path')
const os = require('os')
const readline = require('readline')
const { Client, LocalAuth } = require('whatsapp-web.js')
const qrcode = require('qrcode')

const APP_VERSION = '0.0.11'
const ROOT = __dirname
const CONFIG_PATH = path.join(ROOT, 'config.json')
const LOCK_PATH = path.join(os.tmpdir(), 'mhmixx-connector.lock')

// ---------------------------------------------------------------------------
// Configuração local (config.json) — criada na primeira execução
// ---------------------------------------------------------------------------

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => rl.question(question, (a) => { rl.close(); resolve(a.trim()) }))
}

async function loadConfig() {
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      if (cfg.server_url && cfg.integration_key) return cfg
    } catch { /* intentionally ignored */ }
  }
  console.log('')
  console.log('Primeira execução detectada. Vamos configurar o conector.')
  console.log('Você vai precisar da chave de integração, gerada na tela')
  console.log('INTEGRAÇÕES do painel MHMIXX CONNECT (visível ao Administrador Geral).')
  console.log('')
  // URL do servidor já conhecida no momento do download do pacote (quando o
  // config.json não veio embutido, ela serve de padrão — só a chave é pedida).
  const defaultUrl = ${JSON.stringify(url)}
  let serverUrl = defaultUrl
  if (!serverUrl) {
    serverUrl = (await ask('URL do servidor (ex.: https://mhmixx.goskip.app): ')).replace(/\\/+$/, '')
  }
  const integrationKey = await ask('Chave de integração: ')
  if (/^[0-9a-f]{64}$/.test(integrationKey)) {
    console.warn('AVISO: o valor informado parece ser um HASH SHA-256, e não a chave pura.')
    console.warn('O heartbeat vai falhar com 401. Gere uma nova chave na tela Integrações e')
    console.warn('baixe o ZIP novamente — o config.json do pacote já vem com a chave pura.')
  }
  if (!serverUrl || !integrationKey) {
    console.error('URL e chave são obrigatórias. Encerrando.')
    process.exit(1)
  }
  const cfg = { server_url: serverUrl, integration_key: integrationKey, poll_interval_ms: 60000, heartbeat_ms: 60000 }
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2))
  console.log('Configuração salva em ' + CONFIG_PATH)
  return cfg
}

// ---------------------------------------------------------------------------
// Lock de instância única
// ---------------------------------------------------------------------------

function acquireLock() {
  try {
    if (fs.existsSync(LOCK_PATH)) {
      const pid = parseInt(fs.readFileSync(LOCK_PATH, 'utf8'), 10)
      try {
        process.kill(pid, 0) // processo existe?
        console.error('Já existe um conector em execução (PID ' + pid + '). Encerrando.')
        process.exit(1)
      } catch (_) {
        // PID morto: lock órfão — pode assumir
        fs.unlinkSync(LOCK_PATH)
      }
    }
    fs.writeFileSync(LOCK_PATH, String(process.pid))
  } catch (err) {
    console.error('Não foi possível criar o lock de instância única:', err.message)
    process.exit(1)
  }
}

// ---------------------------------------------------------------------------
// Cliente HTTP (backend)
// ---------------------------------------------------------------------------

const cfgHolder = { value: null }

async function api(path, opts = {}) {
  // v0.0.6: a chave vai SEMPRE no header — se estiver ausente/vazia no
  // config.json, a chamada falha LOCALMENTE com o motivo exato em vez de
  // viajar sem o header e virar um 401 genérico no servidor.
  // v0.0.10: a chave passa a ir TAMBÉM na query string (GET) e no corpo JSON
  // (POST). O servidor registrava 401 "chave ausente" mesmo com a chave
  // carregada do config.json — sinal de que o header personalizado
  // X-Integration-Key é removido no trajeto até a nuvem. Com a chave também
  // no corpo/URL, a autenticação deixa de depender do header.
  const key = String((cfgHolder.value && cfgHolder.value.integration_key) || '')
  if (!key) {
    const err = new Error('Chave de integração ausente no config.json — a chamada nem foi feita ao servidor.')
    err.status = 0
    throw err
  }
  const base = cfgHolder.value.server_url.replace(/\\/+$/, '')
  const method = opts.method || 'GET'
  let target = base + path
  let body = undefined
  if (method === 'GET') {
    // Chave na query string (URL-encoded) — segunda via, além do header.
    target = base + path + (path.indexOf('?') >= 0 ? '&' : '?') + 'integration_key=' + encodeURIComponent(key)
  } else {
    // Chave mesclada no corpo JSON — terceira via, além do header.
    body = JSON.stringify(Object.assign({}, opts.body || {}, { integration_key: key }))
  }
  const res = await fetch(target, {
    method: method,
    headers: {
      'Content-Type': 'application/json',
      'X-Integration-Key': key,
    },
    body: body,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || ('HTTP ' + res.status))
    err.status = res.status
    throw err
  }
  return data
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

// Garante o Chrome que o Puppeteer (dependência do whatsapp-web.js) usa. No
// Windows, o Instalar.bat já baixa com "npx puppeteer browsers install chrome";
// esta rotina é a rede de segurança: baixa no primeiro uso se o navegador
// faltar (evita o erro "Could not find Chrome" na inicialização).
//
// Cache corrompido (bug v0.0.4): pasta win64-* dentro de
// %USERPROFILE%.cachepuppeteerchrome SEM o chrome.exe dentro faz o download
// falhar sempre com "The browser folder ... exists but the executable ... is
// missing". A pasta é detectada e removida ANTES de chamar o download.
function removeCorruptedChromeCache() {
  const base = path.join(os.homedir(), '.cache', 'puppeteer', 'chrome')
  let entries = []
  try {
    entries = fs.readdirSync(base, { withFileTypes: true })
  } catch { return } // sem cache ainda — nada a limpar
  for (const e of entries) {
    if (!e.isDirectory() || !/^win64-/.test(e.name)) continue
    const dir = path.join(base, e.name)
    if (fs.existsSync(path.join(dir, 'chrome-win64', 'chrome.exe'))) continue
    console.warn('Cache corrompido do Chrome detectado e removido: ' + dir)
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch (rmErr) {
      console.warn('Nao foi possivel remover ' + dir + ': ' + (rmErr && rmErr.message ? rmErr.message : rmErr))
    }
  }
}

function findChromeExecutable() {
  // Localiza o chrome.exe no cache do Puppeteer de forma EXPLÍCITA: percorre
  // %USERPROFILE%.cachepuppeteerchromewin64-* e devolve o executável mais
  // recente (por data de modificação da pasta). Robusto contra divergência de
  // versão — o puppeteer procura UMA versão fixa; se o download trouxe outra,
  // a resolução interna dele falha mesmo com o Chrome presente no disco.
  const base = path.join(os.homedir(), '.cache', 'puppeteer', 'chrome')
  let entries = []
  try {
    entries = fs.readdirSync(base, { withFileTypes: true })
  } catch { return '' } // sem cache ainda — nada encontrado
  let best = ''
  let bestTime = -1
  for (const e of entries) {
    if (!e.isDirectory() || !/^win64-/.test(e.name)) continue
    const exe = path.join(base, e.name, 'chrome-win64', 'chrome.exe')
    if (!fs.existsSync(exe)) continue
    let mtime = 0
    try { mtime = fs.statSync(path.join(base, e.name)).mtimeMs } catch { mtime = 0 }
    if (mtime >= bestTime) {
      bestTime = mtime
      best = exe
    }
  }
  return best
}

function findEdgeExecutable() {
  // Fallback: o Microsoft Edge instalado (msedge.exe) usa o mesmo motor do
  // Chrome e funciona com o whatsapp-web.js. Consulta o registro do Windows
  // (App Paths) e os caminhos de instalação padrão — sem abrir o navegador.
  const cands = [
    path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['LOCALAPPDATA'] || path.join(os.homedir(), 'AppData', 'Local'), 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ]
  for (const exe of cands) {
    try {
      if (fs.existsSync(exe)) return exe
    } catch { /* caminho inacessível — tenta o próximo */ }
  }
  try {
    const r = require('child_process')
      .spawnSync('reg query "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe" /ve', { encoding: 'utf8', shell: true })
    const m = r.stdout && String(r.stdout).match(/REG_SZs+(S+msedge.exe)/i)
    if (m && fs.existsSync(m[1])) return m[1]
  } catch { /* sem registro acessível — segue sem Edge */ }
  return ''
}

function ensureChrome() {
  // 1) Cache do Puppeteer: procura o chrome.exe explicitamente (qualquer versão).
  const found = findChromeExecutable()
  if (found) {
    console.log('Chrome encontrado em: ' + found)
    return found
  }
  // 2) Resolução oficial do puppeteer (quando disponível e existente).
  try {
    const p = require('puppeteer')
    const official = p.executablePath()
    if (official && fs.existsSync(official)) {
      console.log('Chrome encontrado em: ' + official)
      return official
    }
  } catch { /* puppeteer não resolvido daqui — tenta baixar */ }
  // 3) Fallback: Microsoft Edge instalado (mesmo motor do Chrome) — evita um
  // download de ~150 MB quando já há um navegador Chromium válido no disco.
  const edge = findEdgeExecutable()
  if (edge) {
    console.log('Chrome do Puppeteer nao encontrado. Usando o Microsoft Edge instalado como alternativa: ' + edge)
    return edge
  }
  // 4) Rede de segurança: baixa o Chrome e localiza o executável de novo.
  removeCorruptedChromeCache()
  console.log('Chrome do Puppeteer nao encontrado. Baixando (pode levar alguns minutos)...')
  try {
    // Comando em STRING ÚNICA com shell:true — passar array de args junto com
    // shell:true é obsoleto e no Windows o argumento "chrome" se perdia na
    // interpolação (o CLI do puppeteer imprimia só a ajuda, sem baixar nada).
    // Na string única o argumento chega intacto.
    const r = require('child_process').spawnSync(
      'npx puppeteer browsers install chrome',
      { stdio: 'inherit', shell: true },
    )
    if (r.status === 0) {
      const downloaded = findChromeExecutable()
      if (downloaded) {
        console.log('Chrome baixado com sucesso. Chrome encontrado em: ' + downloaded)
        return downloaded
      }
      console.error('Chrome baixado, mas o chrome.exe nao foi localizado no cache do Puppeteer.')
    } else {
      console.error('Download do Chrome retornou codigo ' + r.status + '.')
    }
  } catch (err) {
    console.error('Falha ao baixar o Chrome: ' + (err && err.message ? err.message : err))
  }
  console.error('Execute o Instalar.bat novamente, ou rode manualmente: npx puppeteer browsers install chrome')
  return ''
}

// ---------------------------------------------------------------------------
// QR Code em JANELA do navegador (v0.0.6) — nunca mais ASCII no conector.log.
// v0.0.7: a geração do PNG usa qrcode ^1.5.4 (JS puro, sem módulo nativo
// "canvas" — o npm install não exige Visual Studio/node-gyp em momento algum).
// ---------------------------------------------------------------------------

const QR_HTML_PATH = path.join(ROOT, 'qrcode.html')
let qrWindowOpened = false

// Grava qrcode.html com o PNG embutido em base64 e abre no navegador padrão do
// Windows (uma única vez por execução). Nos eventos qr seguintes o arquivo é
// apenas regravado: a página se atualiza sozinha (meta refresh) com o QR novo.
function showQrCode(qr) {
 qrcode.toDataURL(qr, { width: 480, margin: 2 }, (err, dataUrl) => {
   if (err || !dataUrl) {
     console.warn('Nao foi possivel gerar a imagem do QR Code: ' + (err && err.message ? err.message : err))
     return
   }
   const html =
     '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">' +
     '<title>MHMIXX CONNECT - QR Code do WhatsApp</title>' +
     '<meta http-equiv="refresh" content="70">' +
     '<style>body{font-family:Segoe UI,Arial,sans-serif;background:#FFFDF8;color:#302338;text-align:center;padding:40px}' +
     'h1{font-size:22px}img{width:360px;height:360px;background:#fff;border:1px solid #ccc;border-radius:12px;padding:12px}</style>' +
     '</head><body><h1>Vincular o WhatsApp ao MHMIXX CONNECT</h1>' +
     '<p>Escaneie com o celular: <strong>WhatsApp &gt; Aparelhos conectados &gt; Conectar aparelho</strong></p>' +
     '<p><img alt="QR Code do WhatsApp" width="360" height="360" src="' + dataUrl + '"></p>' +
     '<p>O QR Code renova a cada 1 minuto: esta pagina atualiza sozinha com o novo codigo.</p>' +
     '</body></html>'
   try {
     fs.writeFileSync(QR_HTML_PATH, html, 'utf8')
   } catch (wErr) {
     console.warn('Nao foi possivel gravar qrcode.html: ' + (wErr && wErr.message ? wErr.message : wErr))
     return
   }
   if (!qrWindowOpened) {
     qrWindowOpened = true
     require('child_process').spawnSync('start "" "' + QR_HTML_PATH + '"', { shell: true, stdio: 'ignore' })
   }
   console.log('QR Code atualizado em ' + QR_HTML_PATH + ' (aberto no navegador).')
   console.log('Escaneie com o celular: WhatsApp > Aparelhos conectados > Conectar aparelho.')
   console.log('O QR renova a cada ~1 minuto; a pagina do navegador se atualiza sozinha.')
 })
}

// ---------------------------------------------------------------------------
// WhatsApp (whatsapp-web.js)
// ---------------------------------------------------------------------------

let client = null
let waStatus = 'inicializando'
let senderPhone = ''
let sendingEnabled = false // Controlado pelo painel: pausado = nenhum envio
const deliveryAcks = {} // wa_message_id -> id do item na fila (para ack de entrega)

function initWhatsApp(chromePath) {
  const puppeteerOpts = {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
    ],
  }
  // O caminho resolvido explicitamente entra no launch: nunca confiar só na
  // resolução interna de versão do puppeteer (fonte do "Could not find Chrome").
  if (chromePath) puppeteerOpts.executablePath = chromePath
  client = new Client({
    authStrategy: new LocalAuth({ dataPath: path.join(ROOT, '.wwebjs_auth') }),
    puppeteer: puppeteerOpts,
  })

  client.on('qr', (qr) => {
    waStatus = 'aguardando_qr'
    // v0.0.6: QR como IMAGEM no navegador (qrcode.html). Nunca imprimir o QR
    // em ASCII: o stdout do terminal É o conector.log e os blocos estragavam o log.
    showQrCode(qr)
  })

  client.on('ready', async () => {
    waStatus = 'conectado'
    try {
      const me = client.info.wid._serialized
      senderPhone = '+' + me.replace('@c.us', '')
    } catch (_) { senderPhone = '' }
    console.log('')
    console.log('WhatsApp conectado! Remetente: ' + (senderPhone || '(não identificado)'))
  })

  client.on('authenticated', () => { waStatus = 'conectado' })
  client.on('auth_failure', (msg) => {
    waStatus = 'desconectado'
    console.error('Falha de autenticação do WhatsApp: ' + msg)
  })
  client.on('disconnected', (reason) => {
    waStatus = 'desconectado'
    console.warn('WhatsApp desconectado: ' + reason + '. Tentando reconectar em 30s...')
    setTimeout(() => { try { client.initialize() } catch { /* intentionally ignored */ } }, 30000)
  })

  // Ack de entrega (Enviado -> Entregue): whatsapp-web.js emite message_ack,
  // onde ack >= 3 significa entrega confirmada no aparelho do destinatário.
  client.on('message_ack', async (message, ack) => {
    const wid = message && message.id && message.id._serialized
    const itemId = wid && deliveryAcks[wid]
    if (!itemId || ack < 3) return
    try {
      await api('/backend/v1/mhmixx/connector/result', {
        method: 'POST',
        body: { id: itemId, outcome: 'entregue', wa_message_id: wid },
      })
      delete deliveryAcks[wid]
      console.log('  -> Entregue (ack ' + wid + ')')
    } catch { /* novo ack do aparelho tentará de novo */ }
  })

  let chromeRetry = false
  client.initialize().catch((err) => {
    console.error('Erro ao inicializar WhatsApp:', err.message)
    waStatus = 'desconectado'
    // Rede de segurança: se o Chrome faltar, baixa e tenta uma única vez de novo.
    if (!chromeRetry && /Could not find Chrome/i.test(String(err.message))) {
      chromeRetry = true
      const retryPath = ensureChrome()
      if (retryPath) {
        console.log('Tentando iniciar o WhatsApp novamente...')
        client = null
        initWhatsApp(retryPath) // novo Client com o executablePath recém-resolvido
      }
    }
  })
}

// Envia uma mensagem da fila. Retorna { ok, wa_message_id } ou lança.
async function sendToContact(item) {
  // Sanitização: só envia para o número que veio do servidor (contato autorizado).
  const raw = String(item.recipient_phone || '').replace(/\\D/g, '')
  if (!raw) throw new Error('Contato sem telefone válido.')
  let chatId = raw
  if (!(chatId.startsWith('55') && chatId.length === 12) && (chatId.length === 10 || chatId.length === 11)) {
    // Prefixa DDI 55 quando ausente (fixo 10 dígitos / móvel 10-11 dígitos). O
    // nono dígito já faz parte do número do contato — nada é inventado aqui.
    chatId = '55' + chatId
  }
  const jid = chatId + '@c.us'
  const text = String(item.content || item.content_snapshot || '').slice(0, 4000)

  const sent = await client.sendMessage(jid, text) // ack real da biblioteca
  if (!sent || !sent.id || !sent.id._serialized) {
    throw new Error('Biblioteca não confirmou o envio (sem id de mensagem).')
  }
  return { ok: true, wa_message_id: sent.id._serialized }
}

// ---------------------------------------------------------------------------
// Loop da fila — consulta a cada minuto
// ---------------------------------------------------------------------------

async function pollQueue() {
  if (!sendingEnabled) return
  if (waStatus !== 'conectado') return

  let pend
  try {
    pend = await api('/backend/v1/mhmixx/connector/pending')
  } catch (err) {
    console.warn('Falha ao consultar fila:', err.message)
    return
  }
  if (!pend.items || !pend.items.length) return

  for (const item of pend.items) {
    if (!sendingEnabled || waStatus !== 'conectado') return
    try {
      // Reserva atômica e idempotente
      const reserved = await api('/backend/v1/mhmixx/connector/reserve', {
        method: 'POST',
        body: { id: item.id },
      })
      if (!reserved || !reserved.id) continue

      console.log('[' + new Date().toLocaleTimeString('pt-BR') + '] Enviando para', reserved.recipient_name, '(' + reserved.recipient_phone + ')...')
      const result = await sendToContact(reserved)

      // Ack real: registra enviado com o ID da mensagem da biblioteca
      await api('/backend/v1/mhmixx/connector/result', {
        method: 'POST',
        body: {
          id: reserved.id,
          outcome: 'enviado',
          wa_message_id: result.wa_message_id,
        },
      })
      deliveryAcks[result.wa_message_id] = reserved.id
      console.log('  -> Enviado (ack ' + result.wa_message_id + ')')
    } catch (err) {
      console.warn('  -> Erro:', err.message)
      // Registra falha explícita (limite de tentativas no servidor)
      try {
        if (err.status === 409 && /pausad|Modo de testes/i.test(String(err.message))) {
          continue // pausa global ou modo de testes — não registra falha
        }
        await api('/backend/v1/mhmixx/connector/result', {
          method: 'POST',
          body: { id: item.id, outcome: 'falhou', error: err.message.slice(0, 500) },
        })
      } catch { /* intentionally ignored */ }
    }
  }
}

// ---------------------------------------------------------------------------
// Heartbeat
// ---------------------------------------------------------------------------

async function heartbeat() {
  try {
    const res = await api('/backend/v1/mhmixx/connector/heartbeat', {
      method: 'POST',
      body: {
        whatsapp_status: waStatus,
        sender_phone: senderPhone,
        machine: os.hostname(),
        version: APP_VERSION,
      },
    })
    // O painel controla a pausa global e o modo de envio. O servidor só coloca
    // na fila o que o modo permite (no modo de testes, apenas is_test = true);
    // pausado = nenhum envio, nem de teste.
    sendingEnabled = !res.sending_paused
    if (!sendingEnabled) {
      console.log('[' + new Date().toLocaleTimeString('pt-BR') + '] Envios PAUSADOS pelo administrador — nenhum envio será executado.')
    } else if (res.sending_mode !== 'producao') {
      console.log('[' + new Date().toLocaleTimeString('pt-BR') + '] MODO DE TESTES: apenas mensagens de teste serão enviadas.')
    }
  } catch (err) {
    // Diagnóstico: 401 = a chave EXISTE no config.json mas o servidor REJEITOU
    // (ex.: hash em vez da chave pura, ou chave revogada/rotacionada no painel).
    // A chave AUSENTE no config.json é detectada no main(), antes do heartbeat.
    if (err.status === 401) {
      console.warn('Falha no heartbeat: chave de integração REJEITADA pelo servidor (HTTP 401).')
      console.warn('A chave enviada vem de ' + CONFIG_PATH + '. Gere uma nova chave na tela Integrações e baixe o pacote novamente.')
    } else {
      console.warn('Falha no heartbeat:', err.message)
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('MHMIXX CONNECT — Conector Local WhatsApp v' + APP_VERSION)
  console.log('Machine: ' + os.hostname() + ' | Node: ' + process.version)
  console.log('')

  acquireLock()
  cfgHolder.value = await loadConfig()

  // Diagnóstico de chave: deixa claro no log se a chave existe ou não no
  // config.json — sem nunca imprimir o valor dela no log.
  if (cfgHolder.value.integration_key) {
    console.log('Chave de integração carregada de ' + CONFIG_PATH + ' (' + String(cfgHolder.value.integration_key).length + ' caracteres).')
  } else {
    console.error('AVISO: chave de integração AUSENTE no config.json (' + CONFIG_PATH + ').')
  }

  // O whatsapp-web.js usa o Chrome gerenciado pelo Puppeteer. Sem ele, a
  // inicialização falha com "Could not find Chrome". O executável é
  // localizado/baixado aqui e passado EXPLICITAMENTE no launch.
  const chromePath = ensureChrome()

  initWhatsApp(chromePath)
  await heartbeat()
  setInterval(heartbeat, (cfgHolder.value.heartbeat_ms || 60000))
  setInterval(pollQueue, (cfgHolder.value.poll_interval_ms || 60000))

  console.log('Conector iniciado. Mantenha esta janela aberta. Para parar, feche a janela ou rode Parar.bat.')
}

process.on('unhandledRejection', (r) => console.warn('Promessa rejeitada:', r && r.message ? r.message : r))
main().catch((e) => { console.error('Erro fatal:', e); process.exit(1) })
`)
}

// ---------------------------------------------------------------------------
// Instalar.bat — 100% ASCII, CRLF explícito, SEM parênteses (fluxo com goto)
// ---------------------------------------------------------------------------

/**
 * Linhas comuns de inicializacao de um .bat do pacote.
 * Sem parênteses em nenhuma linha: parêntese em texto de echo dentro de um
 * bloco fecha o bloco antecipadamente (". foi inesperado neste momento.").
 */
function batHeader(title: string, logName: string): string[] {
  const L: string[] = []
  L.push('@echo off')
  L.push('chcp 65001 >nul')
  L.push(`title ${title}`)
  L.push('setlocal EnableDelayedExpansion')
  L.push(`set "LOGFILE=%~dp0${logName}"`)
  L.push('cd /d "%~dp0"')
  return L
}

/**
 * v0.0.7 — filtro de dependências NATIVAS do package.json do conector.
 * O npm install no Windows NÃO pode exigir compilador C++/Visual Studio
 * (node-gyp): qualquer pacote desta lista nas chaves que o npm visita
 * (dependencies/devDependencies/optionalDependencies/peerDependencies)
 * é recusado com erro na geração do pacote. A causa real do bug: o
 * "qrcode@0.2.7" (2012) dependia LITERALMENTE de "canvas >= 0.4.3 <=1.0.4"
 * e o node-gyp tentava compilar canvas numa máquina sem o toolset VC++
 * ("gyp ERR! find VS ... missing any VC++ toolset").
 */
export const NATIVE_DEPENDENCY_BLOCKLIST = [
  'canvas',
  'node-gyp',
  'sharp',
  'sqlite3',
  'better-sqlite3',
  'bcrypt',
  'node-sass',
  'fsevents',
  'deasync',
  'libxmljs',
  'pkcs11js',
  'ursa',
  'unix-dgram',
] as const

/** Seções do package.json que o npm visita durante o install. */
const DEP_SECTIONS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const

/** Reconhece um hash SHA-256 guardado no banco (64 hex minúsculos). */
function isNativePackage(name: string): boolean {
  return (NATIVE_DEPENDENCY_BLOCKLIST as readonly string[]).includes(name)
}

/**
 * Garante que NENHUM pacote nativo entrou no package.json embutido.
 * Lança erro com o nome do pacote e a seção — a geração do ZIP falha
 * ANTES de o administrador baixar um pacote que quebraria na máquina dele.
 * Exportada para o validador (scripts/validate-connector-package.mjs) e para
 * os testes exercitarem a MESMA guarda.
 */
export function assertNoNativeDependencies(pkgJson: Record<string, unknown>): void {
  for (const section of DEP_SECTIONS) {
    const deps = (pkgJson[section] || {}) as Record<string, string>
    for (const [name, spec] of Object.entries(deps)) {
      if (isNativePackage(name)) {
        throw new Error(
          `Dependência nativa proibida "${name}" encontrada em "${section}" do package.json do conector — o npm install passaria a exigir Visual Studio/node-gyp no Windows.`,
        )
      }
      // "canvas" escondido numa especificação (ex.: "foo@npm:.../canvas").
      if (typeof spec === 'string') {
        for (const native of NATIVE_DEPENDENCY_BLOCKLIST) {
          if (spec.includes(native)) {
            throw new Error(
              `A especificação de "${name}" em "${section}" menciona o pacote nativo "${native}" ("${spec}") — o npm install passaria a exigir Visual Studio/node-gyp no Windows.`,
            )
          }
        }
      }
    }
  }
}

function buildInstallBat(): string {
  const L: string[] = []
  L.push(...batHeader('MHMIXX CONNECT - Instalacao do Conector', 'instalacao.log'))
  L.push('call :log "=== INICIO DA INSTALACAO ==="')
  L.push('echo ============================================================')
  L.push('echo   MHMIXX CONNECT - Instalacao do Conector Local WhatsApp')
  L.push('echo ============================================================')
  L.push('echo.')
  // Verifica se esta na pasta certa (sem bloco: goto decide o caminho).
  L.push('if exist "index.js" goto check_node')
  L.push('call :log "ERRO: index.js nao encontrado na pasta atual."')
  L.push('echo.')
  L.push('echo [ERRO] Execute este arquivo dentro da pasta do conector.')
  L.push('echo [ERRO] Ele precisa ficar ao lado do arquivo index.js.')
  L.push('echo.')
  L.push('echo O motivo do erro foi gravado no arquivo instalacao.log')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  L.push(':check_node')
  L.push('call :log "Verificando o Node.js..."')
  L.push('echo Verificando o Node.js...')
  // where node: errorlevel 1 = Node ausente no PATH
  L.push('where node >nul 2>nul')
  L.push('if errorlevel 1 goto no_node')
  L.push('goto check_node_version')
  L.push('')
  L.push(':no_node')
  L.push('call :log "ERRO: Node.js nao encontrado no PATH deste computador."')
  L.push('echo.')
  L.push('echo [ERRO] Node.js nao encontrado neste computador.')
  L.push('echo.')
  L.push('echo O conector precisa do Node.js 18 ou superior para funcionar.')
  L.push('echo Baixe a versao LTS em: https://nodejs.org/pt-br')
  L.push('echo Instale com as opcoes padrao e execute este arquivo novamente.')
  L.push('echo.')
  L.push('echo Dica: apos instalar o Node.js, FECHE esta janela e abra o Instalar.bat')
  L.push('echo novamente. O novo PATH so e lido por uma janela nova.')
  L.push('echo.')
  L.push('echo O motivo do erro foi gravado no arquivo instalacao.log')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  // Versao minima (Node 18): avisa sem bloquear. Uma unica linha fisica de
  // for /f, sem bloco entre parenteses.
  L.push(':check_node_version')
  L.push('set "NODE_MAJOR=0"')
  L.push(
    'for /f "tokens=1,2 delims=v." %%A in (\'node --version\') do set /a NODE_MAJOR=%%A*1000+%%B',
  )
  L.push('call :log "Node.js detectado: versao %%NODE_MAJOR%% (major x1000 + minor)."')
  L.push('if !NODE_MAJOR! GEQ 18000 goto check_running')
  L.push('call :log "AVISO: Node.js antigo detectado. Recomenda-se 18 LTS ou superior."')
  L.push('echo.')
  L.push('echo [AVISO] Node.js antigo detectado. Recomenda-se a versao 18 LTS ou superior.')
  L.push('echo O conector pode nao funcionar corretamente com versoes antigas.')
  L.push('echo Instale a versao LTS em https://nodejs.org/pt-br e rode o Instalar.bat de novo.')
  L.push('echo.')
  L.push('echo Deseja continuar com esta versao mesmo assim? Pressione qualquer tecla para')
  L.push('echo continuar ou feche esta janela para abortar a instalacao.')
  L.push('pause >nul')
  L.push('')
  // v0.0.7: npm error cleanup EPERM acontecia quando o conector (node.exe,
  // janela do Iniciar.bat) rodava em paralelo ao npm install — o Windows
  // bloqueia a remocao de arquivos em uso. Aviso NAO bloqueante antes de
  // instalar (fluxo goto/rótulos, sem bloco entre parênteses).
  L.push(':check_running')
  L.push('call :log "Verificando se o conector esta em execucao antes de instalar..."')
  L.push(
    'tasklist /FI "WINDOWTITLE eq MHMIXX CONNECT - Conector WhatsApp*" 2>nul | findstr /I "node.exe" >nul 2>nul',
  )
  L.push('if errorlevel 1 goto install_deps')
  L.push(
    'call :log "AVISO: o conector parece estar em execucao. Recomenda-se fecha-lo ou rodar Parar.bat antes de instalar."',
  )
  L.push('echo [AVISO] O conector parece estar EM EXECUCAO neste computador.')
  L.push('echo Instalar com o conector aberto pode falhar com erro de permissao')
  L.push('echo ao substituir arquivos em uso. Feche a janela do conector ou rode')
  L.push('echo Parar.bat antes de continuar.')
  L.push('echo.')
  L.push('echo Pressione qualquer tecla para tentar instalar mesmo assim,')
  L.push('echo ou feche esta janela para cancelar a instalacao.')
  L.push('pause >nul')
  L.push('')
  L.push(':install_deps')
  L.push('call :log "Instalando dependencias via npm install..."')
  L.push('echo Instalando dependencias. Pode levar alguns minutos na primeira vez...')
  L.push('echo.')
  // O postinstall do puppeteer baixa o Chrome por conta propria e ABORTA o npm
  // install inteiro se o cache estiver corrompido — erro real:
  // "All providers failed for chrome ...: The browser folder (...) exists but
  // the executable (...chrome.exe) is missing". Com os skips abaixo, o npm
  // install NUNCA tenta baixar navegador: o Chrome e garantido apenas pela
  // etapa :install_chrome (npx puppeteer browsers install chrome), que tambem
  // limpa cache corrompido antes de baixar.
  L.push('set "PUPPETEER_SKIP_DOWNLOAD=1"')
  L.push('set "PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=1"')
  L.push('call :log "Postinstall do puppeteer desativado: o Chrome e baixado numa etapa propria."')
  L.push('call npm install --no-audit --no-fund >> "%LOGFILE%" 2>&1')
  L.push('if errorlevel 1 goto npm_fail')
  L.push('goto install_chrome')
  L.push('')
  L.push(':install_chrome')
  L.push('call :log "Verificando o navegador Chrome usado pelo WhatsApp Web - puppeteer..."')
  L.push('echo Verificando o navegador Chrome necessario ao conector.')
  L.push('echo Pode levar alguns minutos. Nao feche esta janela.')
  L.push('echo.')
  // Cache corrompido: pasta do Chrome existe sem o chrome.exe dentro. Nesse
  // estado o download falha com "The browser folder ... exists but the
  // executable ... is missing". Removemos a pasta antes de baixar de novo.
  L.push('set "CHROME_CACHE_BASE=%USERPROFILE%\\.cache\\puppeteer\\chrome"')
  L.push('set "CHROME_CACHE_DIR="')
  L.push(
    'for /f "delims=" %%D in (\'dir /b /ad "%CHROME_CACHE_BASE%" 2^>nul ^| findstr /r "^win64-.*"\') do set "CHROME_CACHE_DIR=%CHROME_CACHE_BASE%\\%%D"',
  )
  L.push('if not defined CHROME_CACHE_DIR goto chrome_cache_ok')
  L.push('if exist "%CHROME_CACHE_DIR%\\chrome-win64\\chrome.exe" goto chrome_cache_ok')
  L.push(
    'call :log "AVISO: cache do Chrome corrompido detectado em %CHROME_CACHE_DIR%. Removendo para baixar de novo."',
  )
  L.push('rmdir /s /q "%CHROME_CACHE_DIR%"')
  L.push('call :log "Cache corrompido removido."')
  L.push('')
  L.push(':chrome_cache_ok')
  L.push('call :log "Baixando o Chrome via npx puppeteer browsers install chrome..."')
  L.push('call npx puppeteer browsers install chrome >> "%LOGFILE%" 2>&1')
  L.push('if errorlevel 1 goto chrome_fail')
  L.push('call :log "Chrome do puppeteer OK."')
  L.push('goto install_done')
  L.push('')
  L.push(':chrome_fail')
  L.push(
    'call :log "ERRO: o download do Chrome falhou. Verificar internet/proxy e rodar o Instalar.bat de novo."',
  )
  L.push('echo [ERRO] Falha ao baixar o Chrome necessario ao conector.')
  L.push('echo Possiveis causas: sem internet, antivirus ou proxy corporativo bloqueando.')
  L.push('echo Detalhes tecnicos completos estao no arquivo instalacao.log')
  L.push('echo Rode o Instalar.bat novamente para tentar de novo.')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  L.push(':npm_fail')
  L.push('call :log "ERRO: npm install falhou. Verificar conexao com a internet e permissoes."')
  L.push('echo.')
  L.push('echo [ERRO] Falha ao instalar dependencias.')
  L.push('echo Possiveis causas: sem internet, antivirus bloqueando ou falta de permissao.')
  L.push('echo Detalhes tecnicos completos estao no arquivo instalacao.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  L.push(':install_done')
  L.push('call :log "=== INSTALACAO CONCLUIDA COM SUCESSO ==="')
  L.push('echo.')
  L.push('echo ============================================================')
  L.push('echo   Instalacao concluida com sucesso!')
  L.push('echo   Para iniciar o conector, execute: Iniciar.bat')
  L.push('echo ============================================================')
  L.push('echo.')
  L.push('echo Um registro completo foi gravado no arquivo instalacao.log')
  L.push('pause')
  L.push('exit /b 0')
  L.push('')
  // Rotina de log: escreve data/hora + texto no arquivo de log e na tela.
  L.push(':log')
  L.push('>> "%LOGFILE%" echo [%DATE% %TIME%] %~1')
  L.push('exit /b 0')
  return toCrlf(L)
}

// ---------------------------------------------------------------------------
// Iniciar.bat — 100% ASCII, CRLF explícito, SEM parênteses (fluxo com goto)
// ---------------------------------------------------------------------------

function buildStartBat(): string {
  const L: string[] = []
  L.push(...batHeader('MHMIXX CONNECT - Conector WhatsApp', 'conector.log'))
  L.push('call :log "=== INICIO DO CONECTOR ==="')
  L.push('where node >nul 2>nul')
  L.push('if errorlevel 1 goto no_node')
  L.push('goto check_node_version')
  L.push('')
  L.push(':no_node')
  L.push('call :log "ERRO: Node.js nao encontrado no PATH deste computador."')
  L.push('echo.')
  L.push('echo [ERRO] Node.js nao encontrado. Instale a versao LTS em https://nodejs.org/pt-br')
  L.push('echo O conector precisa do Node.js 18 ou superior para funcionar.')
  L.push('echo.')
  L.push('echo O motivo do erro foi gravado no arquivo conector.log')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  L.push(':check_node_version')
  L.push('set "NODE_MAJOR=0"')
  L.push(
    'for /f "tokens=1,2 delims=v." %%A in (\'node --version\') do set /a NODE_MAJOR=%%A*1000+%%B',
  )
  L.push('if !NODE_MAJOR! GEQ 18000 goto check_deps')
  L.push('call :log "AVISO: Node.js antigo detectado. Recomenda-se 18 LTS ou superior."')
  L.push('echo.')
  L.push('echo [AVISO] Node.js antigo detectado. Recomenda-se a versao 18 LTS ou superior.')
  L.push('echo Instale a versao LTS em https://nodejs.org/pt-br e rode o Instalar.bat de novo.')
  L.push('echo.')
  L.push('echo Pressione qualquer tecla para tentar iniciar mesmo assim,')
  L.push('echo ou feche esta janela para cancelar.')
  L.push('pause >nul')
  L.push('')
  L.push(':check_deps')
  // v0.0.9 — processo FANTASMA: versoes antigas do conector continuavam rodando
  // em segundo plano (sem janela visivel) depois de o usuario extrair o pacote
  // novo, batendo heartbeat 401 no servidor. Antes de subir o node novo, TODO
  // node.exe cujo comando contenha o caminho deste conector (ou "index.js") e
  // o PID gravado no lock (fonte confiavel mesmo quando a linha de comando nao
  // traz o caminho completo) sao finalizados via PowerShell.
  L.push('call :log "Verificando se existe conector antigo em execucao..."')
  L.push('set "KILL_TARGET=%~dp0index.js"')
  L.push(
    "powershell -NoProfile -Command \"$t = '%KILL_TARGET%'.ToLower(); $k = 0; Get-CimInstance Win32_Process -Filter \\\"name = 'node.exe'\\\" | ForEach-Object { $cl = $_.CommandLine; if ($cl -and ($cl.ToLower().Contains($t) -or $cl.ToLower().Contains('index.js'))) { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $k = 1 } }; if ($k -eq 1) { exit 1 }\" >nul 2>nul",
  )
  L.push('if errorlevel 1 goto killed_old')
  L.push('goto kill_old_lock')
  L.push('')
  L.push(':killed_old')
  L.push('call :log "Encerrando conector antigo em execucao..."')
  L.push('echo Encerrando conector antigo em execucao...')
  L.push('ping -n 3 127.0.0.1 >nul')
  L.push('')
  L.push(':kill_old_lock')
  L.push('set "LOCKPID="')
  L.push('if exist "%TEMP%\\mhmixx-connector.lock" set /p LOCKPID=<"%TEMP%\\mhmixx-connector.lock"')
  L.push('if not defined LOCKPID goto kill_old_done')
  L.push(
    'powershell -NoProfile -Command "Stop-Process -Id %LOCKPID% -Force -ErrorAction SilentlyContinue" >nul 2>nul',
  )
  L.push('del /f /q "%TEMP%\\mhmixx-connector.lock" >nul 2>nul')
  L.push('')
  L.push(':kill_old_done')
  L.push('call :log "Nenhuma instancia antiga restante. Iniciando o conector."')
  L.push('if exist "node_modules" goto start_connector')
  L.push('call :log "ERRO: dependencias nao instaladas. node_modules ausente."')
  L.push('echo.')
  L.push('echo [ERRO] Dependencias nao instaladas. Execute o Instalar.bat primeiro.')
  L.push('echo.')
  L.push('echo O motivo do erro foi gravado no arquivo conector.log')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  L.push(':start_connector')
  L.push('call :log "Iniciando node index.js..."')
  L.push('echo Iniciando o conector MHMIXX CONNECT...')
  L.push('echo Mantenha esta janela aberta enquanto o conector estiver em uso.')
  L.push('echo Se algo falhar, a mensagem de erro aparece abaixo e tambem')
  L.push('echo fica registrada no arquivo conector.log')
  L.push('echo.')
  L.push('node index.js >> "%LOGFILE%" 2>&1')
  L.push('set "NODE_EXIT=%errorlevel%"')
  L.push('call :log "O conector foi encerrado com codigo de saida !NODE_EXIT!."')
  L.push('echo.')
  L.push('if !NODE_EXIT! EQU 0 goto clean_exit')
  L.push('call :log "ERRO: o conector saiu com codigo !NODE_EXIT!. Ver detalhes acima no log."')
  L.push('echo [ERRO] O conector foi encerrado de forma inesperada.')
  L.push('echo Detalhes do erro estao registrados acima e no arquivo conector.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b !NODE_EXIT!')
  L.push('')
  L.push(':clean_exit')
  L.push('call :log "=== CONECTOR ENCERRADO PELO USUARIO ==="')
  L.push('echo O conector foi encerrado.')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 0')
  L.push('')
  // Rotina de log: escreve data/hora + texto no arquivo de log.
  L.push(':log')
  L.push('>> "%LOGFILE%" echo [%DATE% %TIME%] %~1')
  L.push('exit /b 0')
  return toCrlf(L)
}

// ---------------------------------------------------------------------------
// Parar.bat — 100% ASCII, CRLF explícito, SEM parênteses (fluxo com goto)
// ---------------------------------------------------------------------------

function buildStopBat(): string {
  const L: string[] = []
  L.push(...batHeader('MHMIXX CONNECT - Parar Conector', 'parar.log'))
  L.push('call :log "Solicitado encerramento do conector."')
  L.push('echo Encerrando o conector MHMIXX CONNECT...')
  // v0.0.9 — encerra TODOS os processos node do conector, inclusive os em
  // segundo plano SEM janela (o filtro WINDOWTITLE nunca os via e o fantasma
  // de versao antiga ficava batendo heartbeat 401 no servidor).
  L.push('set "KILL_TARGET=%~dp0index.js"')
  L.push(
    'powershell -NoProfile -Command "$t = \'%KILL_TARGET%\'.ToLower(); $k = 0; Get-CimInstance Win32_Process -Filter \\"name = \'node.exe\'\\" | ForEach-Object { $cl = $_.CommandLine; if ($cl -and ($cl.ToLower().Contains($t) -or $cl.ToLower().Contains(\'index.js\'))) { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $k = 1 } }; if ($k -eq 1) { exit 1 }" >> "%LOGFILE%" 2>&1',
  )
  L.push('set "LOCKPID="')
  L.push('if exist "%TEMP%\\mhmixx-connector.lock" set /p LOCKPID=<"%TEMP%\\mhmixx-connector.lock"')
  L.push('if not defined LOCKPID goto stop_lock_done')
  L.push(
    'powershell -NoProfile -Command "Stop-Process -Id %LOCKPID% -Force -ErrorAction SilentlyContinue" >nul 2>nul',
  )
  L.push('del /f /q "%TEMP%\\mhmixx-connector.lock" >nul 2>nul')
  L.push(':stop_lock_done')
  // Janela visivel do conector (titulo fixo) tambem e encerrada, por redundancia.
  L.push(
    'taskkill /F /FI "WINDOWTITLE eq MHMIXX CONNECT - Conector WhatsApp*" /IM node.exe >> "%LOGFILE%" 2>&1',
  )
  L.push('taskkill /F /FI "WINDOWTITLE eq MHMIXX CONNECT*" >> "%LOGFILE%" 2>&1')
  L.push('del /f /q "%TEMP%\\mhmixx-connector.lock" >nul 2>nul')
  L.push('call :log "Conector encerrado com sucesso."')
  L.push('echo.')
  L.push('echo Conector encerrado.')
  L.push('echo Para iniciar novamente, execute Iniciar.bat.')
  L.push('echo Um registro foi gravado no arquivo parar.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 0')
  L.push('')
  // Rotina de log: escreve data/hora + texto no arquivo de log.
  L.push(':log')
  L.push('>> "%LOGFILE%" echo [%DATE% %TIME%] %~1')
  L.push('exit /b 0')
  return toCrlf(L)
}

// ---------------------------------------------------------------------------
// Configurar-Inicio-Automatico.bat — 100% ASCII, CRLF, SEM parênteses
// ---------------------------------------------------------------------------

function buildAutoStartBat(): string {
  const L: string[] = []
  L.push(...batHeader('MHMIXX CONNECT - Inicializacao automatica', 'inicio-automatico.log'))
  L.push('call :log "=== CONFIGURACAO DE INICIO AUTOMATICO ==="')
  L.push('echo ============================================================')
  L.push('echo   Configurar o conector para iniciar com o Windows')
  L.push('echo ============================================================')
  L.push('echo.')
  L.push('echo Este script cria um atalho na pasta Inicializar do Windows,')
  L.push('echo para que o conector inicie automaticamente quando o usuario fizer login.')
  L.push('echo.')
  L.push('if exist "node_modules" goto make_shortcut')
  L.push('call :log "AVISO: dependencias ainda nao instaladas. Execute Instalar.bat antes."')
  L.push('echo [AVISO] Dependencias ainda nao instaladas. Execute o Instalar.bat primeiro,')
  L.push('echo para que o inicio automatico funcione corretamente.')
  L.push('echo.')
  L.push('')
  L.push(':make_shortcut')
  L.push('set "TARGET=%~dp0Iniciar.bat"')
  L.push(
    'set "LINK=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\MHMIXX Conector.lnk"',
  )
  L.push('call :log "Criando atalho em %LINK%"')
  L.push(
    'powershell -NoProfile -ExecutionPolicy Bypass -Command ' +
      "\"$s = (New-Object -ComObject WScript.Shell).CreateShortcut('%LINK%'); " +
      "$s.TargetPath = '%TARGET%'; $s.WorkingDirectory = '%~dp0'; $s.Save()\" " +
      '>> "%LOGFILE%" 2>&1',
  )
  L.push('if errorlevel 1 goto shortcut_fail')
  L.push('goto shortcut_ok')
  L.push('')
  L.push(':shortcut_fail')
  L.push('call :log "ERRO: nao foi possivel criar o atalho de inicio automatico."')
  L.push('echo.')
  L.push('echo [ERRO] Nao foi possivel criar o atalho.')
  L.push('echo Configure manualmente pelo Agendador de Tarefas do Windows.')
  L.push('echo Detalhes tecnicos estao no arquivo inicio-automatico.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  L.push(':shortcut_ok')
  L.push('call :log "Atalho de inicio automatico criado com sucesso."')
  L.push('echo Atalho criado em:')
  L.push('echo   %LINK%')
  L.push('echo O conector vai iniciar automaticamente no proximo login.')
  L.push('echo Para remover o inicio automatico, apague o atalho dessa pasta.')
  L.push('echo.')
  L.push('echo Um registro foi gravado no arquivo inicio-automatico.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 0')
  L.push('')
  // Rotina de log: escreve data/hora + texto no arquivo de log.
  L.push(':log')
  L.push('>> "%LOGFILE%" echo [%DATE% %TIME%] %~1')
  L.push('exit /b 0')
  return toCrlf(L)
}

// ---------------------------------------------------------------------------
// AutoInicio.bat — inicialização automática via chave Run do registro.
// 100% ASCII, CRLF explícito, SEM parêntese em echo e SEM bloco multilinha
// (fluxo 100% goto/rótulos). Ao contrário do Configurar-Inicio-Automatico.bat
// (atalho na pasta Inicializar), aqui a entrada vive em
// HKCU\Software\Microsoft\Windows\CurrentVersion\Run e aponta direto para o
// Iniciar.bat da pasta do conector.
// ---------------------------------------------------------------------------

function buildAutoStartRunBat(): string {
  const L: string[] = []
  L.push(...batHeader('MHMIXX CONNECT - AutoInicio do Conector', 'autoinicio.log'))
  L.push('call :log "=== CONFIGURACAO DE AUTOINICIO VIA REGISTRO ==="')
  L.push('echo ============================================================')
  L.push('echo   MHMIXX CONNECT - Inicio automatico do conector')
  L.push('echo ============================================================')
  L.push('echo.')
  L.push('echo Este script registra o conector para iniciar sozinho quando')
  L.push('echo o Windows ligar, usando a chave Run do registro do usuario.')
  L.push('echo.')
  L.push('set "RUN_KEY=HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"')
  L.push('set "RUN_VALUE=MHMIXX Conector"')
  L.push('set "TARGET=%~dp0Iniciar.bat"')
  L.push('if exist "node_modules" goto check_node')
  L.push('call :log "AVISO: dependencias ainda nao instaladas. Execute Instalar.bat antes."')
  L.push('echo [AVISO] Dependencias ainda nao instaladas. Execute o Instalar.bat primeiro,')
  L.push('echo para que o inicio automatico funcione corretamente.')
  L.push('echo.')
  L.push('')
  L.push(':check_node')
  L.push('where node >nul 2>nul')
  L.push('if errorlevel 1 goto node_missing')
  L.push('goto check_node_version')
  L.push('')
  L.push(':node_missing')
  L.push('call :log "ERRO: Node.js nao encontrado neste computador."')
  L.push('echo.')
  L.push('echo [ERRO] Node.js nao encontrado neste computador.')
  L.push('echo Baixe a versao LTS em https://nodejs.org/pt-br e rode este script de novo.')
  L.push('echo.')
  L.push('echo Um registro foi gravado no arquivo autoinicio.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  L.push(':check_node_version')
  L.push('set "NODE_MAJOR=0"')
  L.push(
    'for /f "tokens=1,2 delims=v." %%A in (\'node --version\') do set /a NODE_MAJOR=%%A*1000+%%B',
  )
  L.push('if !NODE_MAJOR! GEQ 18000 goto make_entry')
  L.push('call :log "AVISO: Node.js antigo detectado. Recomenda-se 18 LTS ou superior."')
  L.push('echo [AVISO] Node.js antigo detectado. Recomenda-se a versao 18 LTS ou superior.')
  L.push('echo.')
  L.push('')
  L.push(':make_entry')
  L.push('call :log "Criando entrada de autoinicio em %RUN_KEY%."')
  L.push(
    'reg add "%RUN_KEY%" /v "%RUN_VALUE%" /t REG_SZ /d "\\"%TARGET%\\"" /f >> "%LOGFILE%" 2>&1',
  )
  L.push('if errorlevel 1 goto reg_fail')
  L.push('goto reg_ok')
  L.push('')
  L.push(':reg_fail')
  L.push('call :log "ERRO: nao foi possivel gravar a entrada de autoinicio no registro."')
  L.push('echo.')
  L.push('echo [ERRO] Nao foi possivel gravar a entrada no registro.')
  L.push('echo Detalhes tecnicos estao no arquivo autoinicio.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  L.push(':reg_ok')
  L.push('call :log "Entrada de autoinicio criada com sucesso."')
  L.push('echo.')
  L.push('echo Inicio automatico configurado com sucesso.')
  L.push('echo O conector vai iniciar sozinho quando o Windows ligar.')
  L.push('echo Para remover, execute RemoverAutoInicio.bat.')
  L.push('echo.')
  L.push('echo Um registro foi gravado no arquivo autoinicio.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 0')
  L.push('')
  // Rotina de log: escreve data/hora + texto no arquivo de log.
  L.push(':log')
  L.push('>> "%LOGFILE%" echo [%DATE% %TIME%] %~1')
  L.push('exit /b 0')
  return toCrlf(L)
}

// ---------------------------------------------------------------------------
// RemoverAutoInicio.bat — remove a entrada da chave Run e confirma.
// Mesmas regras dos demais .bat: ASCII puro, CRLF, goto/rótulos, pause no fim.
// ---------------------------------------------------------------------------

function buildRemoveAutoStartBat(): string {
  const L: string[] = []
  L.push(...batHeader('MHMIXX CONNECT - Remover AutoInicio do Conector', 'remover-autoinicio.log'))
  L.push('call :log "=== REMOCAO DE AUTOINICIO VIA REGISTRO ==="')
  L.push('echo ============================================================')
  L.push('echo   Remover o inicio automatico do conector')
  L.push('echo ============================================================')
  L.push('echo.')
  L.push('echo Este script remove a entrada de autoinicio do conector da')
  L.push('echo chave Run do registro do usuario. O conector deixa de iniciar')
  L.push('echo sozinho quando o Windows ligar.')
  L.push('echo.')
  L.push('set "RUN_KEY=HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"')
  L.push('set "RUN_VALUE=MHMIXX Conector"')
  L.push('call :log "Removendo entrada de autoinicio em %RUN_KEY%."')
  L.push('reg delete "%RUN_KEY%" /v "%RUN_VALUE%" /f >> "%LOGFILE%" 2>&1')
  L.push('if errorlevel 1 goto reg_missing')
  L.push('goto reg_removed')
  L.push('')
  L.push(':reg_missing')
  L.push('call :log "AVISO: entrada de autoinicio nao encontrada. Nada a remover."')
  L.push('echo.')
  L.push('echo [AVISO] Nao havia inicio automatico configurado. Nada foi alterado.')
  L.push('echo.')
  L.push('echo Um registro foi gravado no arquivo remover-autoinicio.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 1')
  L.push('')
  L.push(':reg_removed')
  L.push('call :log "Entrada de autoinicio removida com sucesso."')
  L.push('echo.')
  L.push('echo Inicio automatico removido com sucesso.')
  L.push('echo O conector nao vai mais iniciar sozinho quando o Windows ligar.')
  L.push('echo Para configurar de novo, execute AutoInicio.bat.')
  L.push('echo.')
  L.push('echo Um registro foi gravado no arquivo remover-autoinicio.log')
  L.push('echo.')
  L.push('pause')
  L.push('exit /b 0')
  L.push('')
  // Rotina de log: escreve data/hora + texto no arquivo de log.
  L.push(':log')
  L.push('>> "%LOGFILE%" echo [%DATE% %TIME%] %~1')
  L.push('exit /b 0')
  return toCrlf(L)
}

// ---------------------------------------------------------------------------
// LEIA-ME.txt — UTF-8 com CRLF (legível no Bloco de Notas do Windows)
// ---------------------------------------------------------------------------

function buildReadme(url: string): string {
  return toCrlfText(`# MHMIXX CONNECT — Conector Local WhatsApp (v0.0.11)

Guia de instalação e uso no Windows 10 (ou superior).

## O que é este programa?

É o conector local que faz a ponte entre o painel MHMIXX CONNECT (na internet) e o
WhatsApp de sua empresa, para o envio automático de mensagens operacionais.
Ele funciona **apenas em um computador Windows com internet** e **não precisa de
nenhuma configuração de rede** (não abre portas no roteador, não interfere no SIC,
no SQL Server nem no IIS).

## Pré-requisitos

- Windows 10 ou superior
- **Node.js versão 18 ou superior** — baixe a versão LTS em https://nodejs.org/pt-br
- Acesso à internet (HTTPS de saída — nada de portas abertas)
- Um celular com WhatsApp para escanear o QR Code (uma única vez)

> **NÃO é preciso instalar Visual Studio, compilador C++ nem "Build Tools"**:
> todas as dependências do conector são JavaScript puro — o node-gyp não é
> chamado em momento nenhum da instalação (a partir da v0.0.7).

## Instalação (passo a passo)

1. Extraia o conteúdo deste ZIP em uma pasta fixa, por exemplo \`C:\\MHMIXX-Conector\`.
   > Importante: **não deixe dentro de "Downloads" nem de uma pasta temporária**,
   > pois a sessão do WhatsApp fica salva ali.
2. Dê dois cliques em **Instalar.bat**.
   - Se o Node.js não estiver instalado, o programa avisa e mostra o link para
     baixar (https://nodejs.org/pt-br). Após instalar o Node.js, feche a janela
     e abra o Instalar.bat de novo.
   - Depois ele instala as dependências automaticamente (só na primeira vez) e
     baixa o navegador **Chrome** que o conector usa (pode levar alguns minutos).
     Se um download anterior do Chrome ficou pela metade (cache corrompido), o
     Instalar.bat detecta e refaz o download automaticamente.
   - Todo o andamento fica registrado no arquivo \`instalacao.log\`, na mesma pasta.
3. Dê dois cliques em **Iniciar.bat**.
4. Na **primeira execução**, o conector pode pedir a chave de integração (ela fica
   salva localmente no arquivo \`config.json\`, que nunca é enviado para ninguém):
   - **URL do servidor** — ex.: ${url}
   - **Chave de integração** — gerada na tela **Integrações** do painel MHMIXX
     CONNECT (menu Integrações → botão "Gerar chave"). Visível apenas para o
     Administrador Geral.
   > Se o pacote foi baixado pelo botão **"Baixar conector (.zip)"** na tela
   > Integrações, o arquivo \`config.json\` já vem pronto dentro do ZIP (com a URL
   > e a chave embutidas) e o conector **não pergunta nada** na primeira execução.
5. O **QR Code abre automaticamente no navegador** (página \`qrcode.html\`, criada na
   pasta do conector, com a imagem do código). No celular, abra **WhatsApp →
   Aparelhos conectados → Conectar aparelho** e aponte a câmera para o QR Code.
   O WhatsApp renova o QR a cada ~1 minuto — a página se atualiza sozinha.
6. Quando aparecer "WhatsApp conectado!", está pronto.

## Início automático com o Windows

Dê dois cliques em **AutoInicio.bat**. Isso registra o conector na chave "Run" do
registro do usuário, e o conector passa a abrir sozinho quando o computador liga.
Para desfazer, dê dois cliques em **RemoverAutoInicio.bat**.

Alternativa equivalente: **Configurar-Inicio-Automatico.bat** cria um atalho na pasta
"Inicializar" do Windows com o mesmo efeito. Use um dos dois — não há necessidade
de aplicar os dois.

## Como parar o conector

- Feche a janela preta do conector, **ou**
- Dê dois cliques em **Parar.bat**.

## Sessão do WhatsApp

A sessão vinculada pelo QR Code fica salva na pasta \`.wwebjs_auth\` dentro da pasta do
conector. **Não apague essa pasta** — se apagar, será preciso escanear o QR Code de novo.
Essa pasta e o \`config.json\` são criados localmente e **não fazem parte do pacote ZIP**.

## Modo de testes x modo de produção

Por padrão, o painel MHMIXX CONNECT opera em **modo de testes**: nenhuma mensagem
real da fila é enviada — apenas o **envio de teste** disparado pelo Administrador
Geral na tela Integrações. Quando o administrador ativar o modo de envio (produção),
as mensagens agendadas da fila passam a ser enviadas automaticamente.

## Perguntas frequentes

**O conector está enviando mensagens?**
Veja na tela **Integrações** do painel: status do conector (online/offline), status do
WhatsApp, número remetente conectado, pendências e falhas.

**Nada está sendo enviado — o que fazer?**
1. Verifique se o conector aparece "Online" na tela Integrações.
2. Verifique se o WhatsApp aparece "Conectado" (se não, feche e abra o Iniciar.bat de
   novo e escaneie o QR).
3. Verifique se o administrador **ativou o modo de envio** na tela Integrações (no modo
   de testes, os envios ficam bloqueados — só o envio de teste funciona).

**O painel mostra Offline / erro de chave (HTTP 401)?**
A partir da v0.0.9, **feche e abra o Iniciar.bat**: ele encerra automaticamente qualquer
conector antigo que tenha ficado rodando em segundo plano (versões antigas enviavam a
chave de um jeito que o servidor rejeita — a v0.0.6 em diante envia sempre no header
X-Integration-Key, e o servidor agora também aceita a chave pelo corpo ou pela URL).
A partir da v0.0.10, **a chave viaja nas três vias ao mesmo tempo** (header, URL e
corpo): mesmo se o header X-Integration-Key for removido no caminho até a internet,
o servidor continua autenticando o conector pelo corpo/URL.
Se ainda assim aparecer 401, baixe o pacote novamente na tela Integrações — a chave
pura vem embutida no config.json — e rode Instalar.bat, depois Iniciar.bat.

**Preciso programar algo ou editar código?**
Não. Com o config.json embutido no pacote não há nada para configurar à mão; sem ele,
o Iniciar.bat pergunta a chave na primeira execução.

**Posso instalar em mais de um computador?**
Não é recomendado: o conector reserva cada mensagem atomicamente no servidor, mas a
sessão do WhatsApp deve ser única por número remetente.

## Segurança

- O conector **só envia** para os contatos autorizados que vêm da fila do servidor.
- A chave de integração é pessoal e intransferível: se suspeitar de vazamento, revogue
  e gere outra na tela Integrações.
- Nenhuma porta é aberta no computador ou no roteador.
- Nenhum mecanismo para contornar bloqueios do WhatsApp é incluído.
`)
}

// ---------------------------------------------------------------------------
// Montagem do pacote
// ---------------------------------------------------------------------------

/**
 * Monta o conteúdo de todos os arquivos do pacote do conector.
 * Quando a chave de integração ativa é conhecida no momento do download, ela é
 * embutida como config.json: o administrador NÃO edita nenhum arquivo — o
 * conector já nasce configurado (URL + chave).
 */
export function buildConnectorFiles(serverUrl: string, integrationKey?: string): ConnectorFile[] {
  const url = serverUrl.replace(/\/+$/, '')

  // Defesa em profundidade: NUNCA montar o config.json com o hash do banco.
  if (integrationKey && isStoredHash(integrationKey)) {
    throw new Error(
      'O valor recebido para embutir no config.json é um hash SHA-256 (64 hex), não a chave pura. ' +
        'Gere uma nova chave na tela Integrações e baixe o pacote em seguida.',
    )
  }

  const files: ConnectorFile[] = [{ name: 'index.js', content: buildIndexJs(url) }]

  if (integrationKey) {
    // JSON.stringify gera "\n" entre propriedades: normaliza para CRLF.
    const configJson = toCrlfText(
      JSON.stringify(
        {
          server_url: url,
          integration_key: integrationKey,
          poll_interval_ms: 60000,
          heartbeat_ms: 60000,
        },
        null,
        2,
      ),
    )
    files.push({ name: 'config.json', content: configJson })
  }

  files.push(
    { name: 'package.json', content: buildPackageJson() },
    { name: 'Instalar.bat', content: buildInstallBat() },
    { name: 'Iniciar.bat', content: buildStartBat() },
    { name: 'Parar.bat', content: buildStopBat() },
    { name: 'Configurar-Inicio-Automatico.bat', content: buildAutoStartBat() },
    { name: 'AutoInicio.bat', content: buildAutoStartRunBat() },
    { name: 'RemoverAutoInicio.bat', content: buildRemoveAutoStartBat() },
    { name: 'LEIA-ME.txt', content: buildReadme(url) },
  )

  // v0.0.7: NENHUMA dependência nativa pode entrar no pacote — a geração do
  // ZIP falha ANTES de o administrador baixar algo que exigiria node-gyp.
  assertNoNativeDependencies(JSON.parse(buildPackageJson()))
  for (const f of files) assertPackageFile(f.name, f.content)
  return files
}

function buildPackageJson(): string {
  return toCrlfText(`{
  "name": "mhmixx-connector",
  "version": "0.0.11",
  "description": "Conector local Windows do MHMIXX CONNECT para envio de mensagens WhatsApp via whatsapp-web.js",
  "main": "index.js",
  "scripts": {
    "start": "node index.js"
  },
  "dependencies": {
    "whatsapp-web.js": "^1.34.8",
    "qrcode": "^1.5.4"
  },
  "engines": {
    "node": ">=18"
  }
}
`)
}
