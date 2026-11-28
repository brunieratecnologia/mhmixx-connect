// MHMIXX CONNECT v0.0.2 — Conector Local Windows (whatsapp-web.js)
// Conteúdo dos arquivos do pacote ZIP que o administrador baixa na tela Integrações.
// Tudo em português. O conector roda no Windows 10, não abre portas no roteador e
// não interfere no SIC/SQL Server/IIS: apenas faz HTTPS de saída para o servidor.

export interface ConnectorFile {
  name: string
  content: string
}

export function buildConnectorFiles(serverUrl: string, integrationKey?: string): ConnectorFile[] {
  const url = serverUrl.replace(/\/+$/, '')
  const q = (s: string) => s // placeholder p/ aspas simples

  const indexJs = `/**
 * MHMIXX CONNECT — Conector Local Windows para WhatsApp (whatsapp-web.js)
 * v0.0.2
 *
 * Fluxo:
 *  1. Mostra QR Code no terminal para vincular o WhatsApp (sessão persistente LocalAuth).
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
const qrTerminal = require('qrcode-terminal')

const APP_VERSION = '0.0.2'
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
  console.log('Você vai precisar da URL do servidor e da chave de integração,')
  console.log('geradas na tela INTEGRAÇÕES do painel MHMIXX CONNECT.')
  console.log('')
  const serverUrl = (await ask('URL do servidor (ex.: https://mhmixx.goskip.app): ')).replace(/\\/+$/, '')
  const integrationKey = await ask('Chave de integração: ')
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
  const res = await fetch(cfgHolder.value.server_url.replace(/\\/+$/, '') + path, {
    method: opts.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Integration-Key': cfgHolder.value.integration_key,
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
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

// ---------------------------------------------------------------------------
// WhatsApp (whatsapp-web.js)
// ---------------------------------------------------------------------------

let client = null
let waStatus = 'inicializando'
let senderPhone = ''
let sendingEnabled = false // Controlado pelo painel: pausado = nenhum envio
const deliveryAcks = {} // wa_message_id -> id do item na fila (para ack de entrega)

function initWhatsApp() {
  client = new Client({
    authStrategy: new LocalAuth({ dataPath: path.join(ROOT, '.wwebjs_auth') }),
    puppeteer: {
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    },
  })

  client.on('qr', (qr) => {
    waStatus = 'aguardando_qr'
    console.log('')
    console.log('=====================================================')
    console.log(' ESCANEIE O QR CODE ABAIXO COM O CELULAR DO WHATSAPP')
    console.log(' (WhatsApp > Aparelhos conectados > Conectar aparelho)')
    console.log('=====================================================')
    qrTerminal.generate(qr, { small: true })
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

  client.initialize().catch((err) => {
    console.error('Erro ao inicializar WhatsApp:', err.message)
    waStatus = 'desconectado'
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
    console.warn('Falha no heartbeat:', err.message)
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

  initWhatsApp()
  await heartbeat()
  setInterval(heartbeat, (cfgHolder.value.heartbeat_ms || 60000))
  setInterval(pollQueue, (cfgHolder.value.poll_interval_ms || 60000))

  console.log('Conector iniciado. Mantenha esta janela aberta. Para parar, feche a janela ou rode Parar.bat.')
}

process.on('unhandledRejection', (r) => console.warn('Promessa rejeitada:', r && r.message ? r.message : r))
main().catch((e) => { console.error('Erro fatal:', e); process.exit(1) })
`

  // Quando a chave de integração ativa é conhecida no momento do download, ela é
  // embutida como config.json no pacote: o administrador NÃO precisa editar
  // nenhum arquivo — o conector já nasce configurado (URL + chave).
  const configJson = integrationKey
    ? JSON.stringify(
        {
          server_url: url,
          integration_key: integrationKey,
          poll_interval_ms: 60000,
          heartbeat_ms: 60000,
        },
        null,
        2,
      ) + '\n'
    : null

  const packageJson = `{
  "name": "mhmixx-connector",
  "version": "0.0.2",
  "description": "Conector local Windows do MHMIXX CONNECT para envio de mensagens WhatsApp via whatsapp-web.js",
  "main": "index.js",
  "scripts": {
    "start": "node index.js"
  },
  "dependencies": {
    "whatsapp-web.js": "^1.26.0",
    "qrcode-terminal": "^0.12.0"
  },
  "engines": {
    "node": ">=18"
  }
}
`

  const installBat = `@echo off
chcp 65001 >nul
title MHMIXX CONNECT - Instalacao do Conector
setlocal EnableDelayedExpansion
echo ============================================================
echo   MHMIXX CONNECT - Instalacao do Conector Local WhatsApp
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERRO] Node.js nao encontrado neste computador.
    echo.
    echo O conector precisa do Node.js 18 ou superior para funcionar.
    echo Baixe a versao LTS em: https://nodejs.org/pt-br
    echo Instale com as opcoes padrao e execute este arquivo novamente.
    echo.
    pause
    exit /b 1
)
rem Verificacao de versao minima (Node 18) — avisa sem bloquear instalacao.
for /f "delims=v. " %%V in ('node --version') do set "NODE_MAJOR=%%V"
if !NODE_MAJOR! LSS 18 (
    echo [AVISO] Node.js !NODE_MAJOR! detectado. Recomenda-se a versao 18 LTS ou superior.
    echo O conector pode nao funcionar corretamente com versoes antigas.
    echo.
)

echo Node.js encontrado:
node --version
echo.

cd /d "%~dp0"
echo Instalando dependencias ^(pode levar alguns minutos na primeira vez^)...
echo.
call npm install --no-audit --no-fund
if errorlevel 1 (
    echo.
    echo [ERRO] Falha ao instalar dependencias. Verifique sua conexao com a internet.
    pause
    exit /b 1
)

echo.
echo ============================================================
echo   Instalacao concluida com sucesso!
echo   Para iniciar o conector, execute: Iniciar.bat
echo ============================================================
echo.
pause
`

  const startBat = `@echo off
chcp 65001 >nul
title MHMIXX CONNECT - Conector WhatsApp
setlocal EnableDelayedExpansion
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERRO] Node.js nao encontrado. Instale a versao LTS em https://nodejs.org/pt-br
    echo O conector precisa do Node.js 18 ou superior para funcionar.
    pause
    exit /b 1
)
for /f "delims=v. " %%V in ('node --version') do set "NODE_MAJOR=%%V"
if !NODE_MAJOR! LSS 18 (
    echo [AVISO] Node.js !NODE_MAJOR! detectado. Recomenda-se a versao 18 LTS ou superior.
    pause
)

if not exist "node_modules" (
    echo Dependencias nao instaladas. Execute Instalar.bat primeiro.
    pause
    exit /b 1
)

echo Iniciando o conector MHMIXX CONNECT...
echo Mantenha esta janela aberta enquanto o conector estiver em uso.
echo.

node index.js
pause
`

  const stopBat = `@echo off
chcp 65001 >nul
title MHMIXX CONNECT - Parar Conector
echo Encerrando o conector MHMIXX CONNECT...

rem Encerra apenas a janela do conector (titulo fixo acima), nao outros processos Node.
taskkill /F /FI "WINDOWTITLE eq MHMIXX CONNECT - Conector WhatsApp*" /IM node.exe >nul 2>nul
taskkill /F /FI "WINDOWTITLE eq MHMIXX CONNECT*" >nul 2>nul
del /f /q "%TEMP%\\mhmixx-connector.lock" >nul 2>nul

echo Conector encerrado.
echo Para iniciar novamente, execute Iniciar.bat.
pause
`

  const autoStartBat = `@echo off
chcp 65001 >nul
title MHMIXX CONNECT - Inicializacao automatica
echo ============================================================
echo   Configurar o conector para iniciar com o Windows
echo ============================================================
echo.
echo Este script cria um atalho na pasta Inicializar do Windows,
echo para que o conector inicie automaticamente quando o usuario fizer login.
echo.

cd /d "%~dp0"

if not exist "node_modules" (
    echo [AVISO] Dependencias ainda nao instaladas. Execute Instalar.bat primeiro,
    echo para que o inicio automatico funcione corretamente.
    echo.
)

set "TARGET=%~dp0Iniciar.bat"
set "LINK=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\MHMIXX Conector.lnk"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
 "$s = (New-Object -ComObject WScript.Shell).CreateShortcut('%LINK%'); $s.TargetPath = '%TARGET%'; $s.WorkingDirectory = '%~dp0'; $s.Save()"

if errorlevel 1 (
    echo [ERRO] Nao foi possivel criar o atalho. Configure manualmente pelo Agendador de Tarefas.
) else (
    echo Atalho criado em:
    echo   %LINK%
    echo O conector vai iniciar automaticamente no proximo login.
    echo Para remover o inicio automatico, apague o atalho dessa pasta.
)

echo.
pause
`

  const readme = `# MHMIXX CONNECT — Conector Local WhatsApp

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

## Instalação (passo a passo)

1. Extraia o conteúdo deste ZIP em uma pasta fixa, por exemplo \`C:\\MHMIXX-Conector\`.
   > Importante: **não deixe dentro de "Downloads" nem de uma pasta temporária**,
   > pois a sessão do WhatsApp fica salva ali.
2. Dê dois cliques em **Instalar.bat**.
   - Se o Node.js não estiver instalado, o programa avisa e mostra o link para baixar (https://nodejs.org/pt-br).
   - Depois ele instala as dependências automaticamente (só na primeira vez).
3. Dê dois cliques em **Iniciar.bat**.
4. Na **primeira execução**, o conector vai pedir duas informações (elas ficam salvas
   localmente no arquivo \`config.json\`, que nunca é enviado para ninguém):
   - **URL do servidor** — ex.: ${q(url)}
   - **Chave de integração** — gerada na tela **Integrações** do painel MHMIXX CONNECT
  (menu Integrações → botão "Gerar chave"). Visível apenas para o Administrador Geral.
 > Se o pacote foi baixado pelo botão **"Baixar conector (.zip)"** na tela Integrações,
 > o arquivo \`config.json\` já vem pronto dentro do ZIP (com a chave embutida) e o
 > conector **não pergunta nada** na primeira execução.
5. Um **QR Code** vai aparecer no terminal. No celular, abra **WhatsApp → Aparelhos
   conectados → Conectar aparelho** e aponte a câmera para o QR Code.
6. Quando aparecer "WhatsApp conectado!", está pronto.

## Início automático com o Windows

Dê dois cliques em **Configurar-Inicio-Automatico.bat**. Isso cria um atalho na pasta
"Inicializar" do Windows, e o conector passa a abrir sozinho quando o computador liga.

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

**Preciso programar algo ou editar código?**
Não. A configuração é feita pelo próprio Iniciar.bat, que pergunta a URL e a chave na
primeira execução.

**Posso instalar em mais de um computador?**
Não é recomendado: o conector reserva cada mensagem atomicamente no servidor, mas a
sessão do WhatsApp deve ser única por número remetente.

## Segurança

- O conector **só envia** para os contatos autorizados que vêm da fila do servidor.
- A chave de integração é pessoal e intransferível: se suspeitar de vazamento, revogue
  e gere outra na tela Integrações.
- Nenhuma porta é aberta no computador ou no roteador.
- Nenhum mecanismo para contornar bloqueios do WhatsApp é incluído.
`

  const files: ConnectorFile[] = [{ name: 'index.js', content: indexJs }]
  if (configJson !== null) {
    files.push({ name: 'config.json', content: configJson })
  }
  files.push(
    { name: 'package.json', content: packageJson },
    { name: 'Instalar.bat', content: installBat },
    { name: 'Iniciar.bat', content: startBat },
    { name: 'Parar.bat', content: stopBat },
    { name: 'Configurar-Inicio-Automatico.bat', content: autoStartBat },
    { name: 'LEIA-ME.txt', content: readme },
  )
  return files
}
