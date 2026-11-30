// Validação do pacote do conector (bug: .bat com LF/UTF-8 quebravam o cmd.exe;
// depois: blocos com parênteses e ")" em texto de echo dentro de bloco quebravam
// o parse com ". foi inesperado neste momento.").
// Gera o pacote com buildConnectorFiles, monta o ZIP com createZip, EXTRAI o ZIP
// byte a byte (conferindo CRC32) e valida cada arquivo extraído:
//   - nenhum LF que não venha precedido de CR (CRLF puro);
//   - .bat 100% ASCII visível, sem BOM, com comandos íntegros;
//   - .bat SEM parêntese em TEXTO de echo e SEM bloco multilinha if/for — a causa
//     real de ". foi inesperado neste momento." — com fluxo 100% goto/rotulos
//     (parênteses em `for /f ... in ('cmd')` e no PowerShell (New-Object) são
//     sintaxe OBRIGATÓRIA e ficam — mesma regra da guarda assertPackageFile);
//   - cada .bat termina com pause e exit /b (nunca fecha sem mostrar o motivo);
//   - cada .bat grava log com data/hora (rotina :log + LOGFILE);
//   - v0.0.11: whatsapp-web.js ^1.34.8 no package.json embutido (correção do
//     erro "No LID for user" do WhatsApp); a checagem de versão segue exigindo
//     coerência APP_VERSION = package.json = LEIA-ME;
//   - v0.0.10: index.js manda a chave em TRÊS vias (header X-Integration-Key,
//     query integration_key no GET, campo integration_key no corpo do POST);
//   - v0.0.8: NENHUMA dependência NATIVA (canvas, sharp, sqlite3 etc.) no
//     package.json embutido — o npm install no Windows NUNCA exige Visual
//     Studio/node-gyp (o qrcode 0.2.x antigo puxava canvas via node-gyp);
//   - config.json continua parseável como JSON.
// Execução: node scripts/validate-connector-package.mjs
// (os testes unitários equivalentes ficam em src/lib/connectorPackage.test.ts)
import { readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Transpila um arquivo TS do projeto para CommonJS e carrega em memória. */
function loadTsModule(rel) {
  const file = path.join(ROOT, rel)
  const src = readFileSync(file, 'utf8')
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const mod = { exports: {} }
  new Function('exports', 'require', 'module', '__filename', '__dirname', js)(
    mod.exports,
    require,
    mod,
    file,
    path.dirname(file),
  )
  return mod.exports
}

const { buildConnectorFiles, assertNoNativeDependencies, NATIVE_DEPENDENCY_BLOCKLIST } =
  loadTsModule('src/lib/connectorPackage.ts')
const { createZip } = loadTsModule('src/lib/zip.ts')
// v0.0.7: guardas exportadas (assertNoNativeDependencies + blocklist) usadas
// abaixo contra o package.json EMBUTIDO — mesma fonte que os testes unitários.

// --- CRC32 (mesmo polinômio do zip.ts) --------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[i] = c >>> 0
  }
  return t
})()
function crc32(data) {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

let failures = 0
const ok = (msg) => console.log('  OK  ' + msg)
const fail = (msg) => {
  failures++
  console.error('  FALHA ' + msg)
}

// --- Gera o pacote -------------------------------------------------------------
const SERVER_URL = 'https://mhmixx.goskip.app/'
const KEY = 'chave-de-teste-0123456789abcdef'
const files = buildConnectorFiles(SERVER_URL, KEY)
console.log('Pacote gerado: ' + files.map((f) => f.name).join(', '))
if (files.length !== 9) fail('esperava 9 arquivos, veio ' + files.length)

// --- Valida o conteúdo ANTES do ZIP --------------------------------------------
const BAT_NAMES = [
  'Instalar.bat',
  'Iniciar.bat',
  'Parar.bat',
  'Configurar-Inicio-Automatico.bat',
  'AutoInicio.bat',
  'RemoverAutoInicio.bat',
]
const LOG_BY_BAT = {
  'Instalar.bat': 'instalacao.log',
  'Iniciar.bat': 'conector.log',
  'Parar.bat': 'parar.log',
  'Configurar-Inicio-Automatico.bat': 'inicio-automatico.log',
  'AutoInicio.bat': 'autoinicio.log',
  'RemoverAutoInicio.bat': 'remover-autoinicio.log',
}
// .bat que executam o Node precisam da checagem where node + versao >= 18;
// RemoverAutoInicio.bat só mexe no registro e não roda Node.
const BAT_WITH_NODE = [
  'Instalar.bat',
  'Iniciar.bat',
  'Configurar-Inicio-Automatico.bat',
  'AutoInicio.bat',
]
const NODE_FOR_F_LINE =
  'for /f "tokens=1,2 delims=v." %%A in (\'node --version\') do set /a NODE_MAJOR=%%A*1000+%%B'

function validateContent(name, content) {
  const bareLf = content.replace(/\r\n/g, '')
  if (/[\r\n]/.test(bareLf)) fail(`${name}: contém LF sem CR (ou CR órfão) — cmd.exe quebra`)
  const bytes = new TextEncoder().encode(content)
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) fail(`${name}: contém BOM`)
  if (name.endsWith('.bat')) {
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] > 0x7e) {
        fail(`${name}: byte não-ASCII 0x${bytes[i].toString(16)} na posição ${i}`)
        break
      }
    }
    const lines = content.split('\r\n')
    if (lines[0] !== '@echo off')
      fail(`${name}: primeira linha é "${lines[0]}", esperava "@echo off"`)
    if (!lines.some((l) => l === 'chcp 65001 >nul')) fail(`${name}: falta "chcp 65001 >nul"`)
    if (!lines.some((l) => l.startsWith('setlocal'))) fail(`${name}: falta "setlocal"`)

    // Mesma regra da guarda assertPackageFile (src/lib/connectorPackage.ts):
    // parêntese em TEXTO de echo e bloco multilinha são a causa direta do
    // ". foi inesperado neste momento." — já `for /f ... in ('cmd')` e o
    // PowerShell (New-Object) são sintaxe OBRIGATÓRIA e ficam. Sem essa
    // relativização o validador reprovava o próprio pacote válido.
    const parenLines = lines
      .map((l, i) => [i + 1, l])
      .filter(([, l]) => {
        const t = l.trim()
        if (/^@?echo\b/i.test(t)) return /[()]/.test(t) // ")" em texto de echo
        return /\(\s*$/.test(t) || /^\s*\)/.test(t) // abre/fecha bloco multilinha
      })
    if (parenLines.length)
      fail(
        `${name}: parêntese em echo ou bloco multilinha em ${parenLines.length} linha(s), proibidos (usar goto): ${JSON.stringify(parenLines.slice(0, 3))}`,
      )

    // Nunca encerra sem mostrar o motivo: toda saída passa por pause + exit /b.
    const nonEmpty = lines.filter((l) => l !== '')
    const last = nonEmpty[nonEmpty.length - 1]
    if (last !== 'exit /b 0' && last !== 'exit /b 1')
      fail(`${name}: última linha "${last}" não é "exit /b", o script pode fechar sem motivo`)
    if (!nonEmpty.includes('pause'))
      fail(`${name}: nenhum pause — janela fecharia sem mostrar motivo`)
    if (!nonEmpty.some((l) => l.startsWith(':log'))) fail(`${name}: falta rotina de log ":log"`)
    if (!lines.some((l) => l.includes('LOGFILE='))) fail(`${name}: falta LOGFILE (arquivo de log)`)
    if (!nonEmpty.some((l) => l.includes('[')) || !nonEmpty.some((l) => l.includes('%DATE%')))
      fail(`${name}: log sem data/hora (%DATE%/%TIME%)`)

    // Linhas quebradas no meio de um comando echo/setlocal (o sintoma do bug)
    const broken = lines.filter((l) => /^(tlocal|ho(\.|\s|$)|errorlevel)/.test(l.trim()))
    if (broken.length) fail(`${name}: linhas parecem cortadas no meio: ${JSON.stringify(broken)}`)
    if (!lines.every((l) => l === '' || l === l.trimEnd()))
      fail(`${name}: linha com espaço antes da quebra`)
  }
}

console.log('\nConteúdo dos arquivos (antes do ZIP):')
for (const f of files) {
  const before = failures
  validateContent(f.name, f.content)
  if (failures === before) ok(f.name)
}

// index.js gerado precisa ser JavaScript sintaticamente válido (node --check)
// e manter as construções essenciais do conector (whatsapp-web.js, LocalAuth,
// QR no terminal, chave via header X-Integration-Key, config.json).
{
  const idx = files.find((f) => f.name === 'index.js')
  if (!idx) {
    fail('index.js: ausente no pacote')
  } else {
    for (const needle of [
      "require('whatsapp-web.js')",
      'LocalAuth',
      'qrcode',
      'X-Integration-Key',
      'config.json',
      'sendMessage',
      'message_ack',
    ]) {
      if (!idx.content.includes(needle)) fail(`index.js: construção essencial ausente: ${needle}`)
    }
    if (idx.content.includes('${'))
      fail('index.js: interpolação de template sobreviveu no arquivo gerado')
    const tmpDir = path.join(ROOT, '.qa-connector-tmp')
    rmSync(tmpDir, { recursive: true, force: true })
    mkdirSync(tmpDir)
    const tmpFile = path.join(tmpDir, 'index.js')
    writeFileSync(tmpFile, idx.content, 'utf8')
    try {
      execFileSync(process.execPath, ['--check', tmpFile], { stdio: 'pipe' })
      ok('index.js: sintaxe válida (node --check)')
    } catch (e) {
      fail('index.js: node --check reprovou: ' + String(e.stderr || e.message))
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  }
}

// v0.0.5 — ensureChrome do index.js: limpa cache win64-* corrompido antes do
// download, chama o CLI do puppeteer com comando em STRING ÚNICA (array de
// args + shell:true disparava DEP0190 e o argumento "chrome" se perdia — o CLI
// imprimia só a ajuda, sem baixar nada), LOCALIZA o chrome.exe explicitamente no
// cache (findChromeExecutable — o puppeteer procura versão fixa e falha com
// "Could not find Chrome" mesmo após o download bem-sucedido) e o passa como
// executablePath no launch; o Microsoft Edge instalado é aceito como fallback
// antes de qualquer download novo (findEdgeExecutable).
{
  const idx = files.find((f) => f.name === 'index.js')
  if (!idx) {
    fail('index.js: ausente no pacote')
  } else {
    const c = idx.content
    const idxCleanup = c.indexOf('removeCorruptedChromeCache()')
    const idxSpawn = c.indexOf("'npx puppeteer browsers install chrome'")
    if (idxCleanup === -1 || idxSpawn === -1) {
      fail('index.js: rotina ensureChrome incompleta (limpeza ou download ausente)')
    } else {
      if (idxSpawn < idxCleanup)
        fail('index.js: limpeza de cache precisa rodar ANTES do download do Chrome')
      else ok('index.js: limpeza de cache corrompido antes do download (ensureChrome)')
      // v0.0.5 — localização explícita do chrome.exe + executablePath no launch.
      const idxEdge = c.indexOf('function findEdgeExecutable()')
      const idxLaunchPath = c.indexOf('puppeteerOpts.executablePath = chromePath')
      if (!c.includes('function findChromeExecutable()'))
        fail('index.js: findChromeExecutable ausente (localização explícita do chrome.exe)')
      else if (idxLaunchPath === -1)
        fail('index.js: executablePath do Chrome não entra no puppeteer.launch')
      else ok('index.js: chrome.exe localizado no cache e passado no executablePath')
      if (idxEdge === -1) {
        fail('index.js: findEdgeExecutable ausente (fallback do Microsoft Edge)')
      } else {
        for (const needle of [
          "'Microsoft', 'Edge', 'Application', 'msedge.exe'",
          'App Paths\\\\msedge.exe',
        ]) {
          if (!c.includes(needle)) fail(`index.js: fallback do Edge sem ${needle}`)
        }
        if (idxEdge < idxLaunchPath && idxEdge > c.indexOf('function findChromeExecutable()'))
          ok('index.js: Microsoft Edge instalado aceito como fallback antes de baixar')
        else fail('index.js: fallback do Edge fora de ordem no ensureChrome')
      }
      for (const needle of [
        "path.join(os.homedir(), '.cache', 'puppeteer', 'chrome')",
        '/^win64-/',
        "path.join(dir, 'chrome-win64', 'chrome.exe')",
        'fs.rmSync(dir, { recursive: true, force: true })',
      ]) {
        if (!c.includes(needle)) fail(`index.js: limpeza de cache sem ${needle}`)
      }
      // Array de args + shell:true é DEP0190 e perde o argumento no Windows.
      if (/spawnSync\(\s*'npx',\s*\[/.test(c))
        fail('index.js: spawnSync com array de args + shell:true (DEP0190, argumento perdido)')
      else ok('index.js: Chrome baixado com comando em string única (args intactos)')
    }
    // Coerência de versão: cabeçalho do log = package.json = LEIA-ME.
    const v = c.match(/APP_VERSION = '([0-9.]+)'/)?.[1]
    const pkg = files.find((f) => f.name === 'package.json')
    const readme = files.find((f) => f.name === 'LEIA-ME.txt')
    if (v !== '0.0.11') fail(`index.js: APP_VERSION deveria ser 0.0.11, veio ${v}`)
    else if (!pkg || JSON.parse(pkg.content).version !== v)
      fail('index.js: package.json com versão divergente')
    else if (!readme || !readme.content.includes('v' + v))
      fail('index.js: LEIA-ME com versão divergente')
    else ok('index.js: versão 0.0.11 coerente com package.json e LEIA-ME')
  }
}

// v0.0.10 (mantido na v0.0.11) — a chave de integração viaja em TRÊS vias:
// header X-Integration-Key (mantido por redundância), query string
// integration_key no GET e campo integration_key no corpo JSON do POST.
// Motivo: o servidor registrava 401 "chave ausente" mesmo com o conector
// carregando a chave de 64 caracteres do config.json — algo no trajeto até o
// Skip Cloud remove o header personalizado; com a chave também no corpo/URL a
// autenticação não depende mais dele.
{
  const idx = files.find((f) => f.name === 'index.js')
  if (!idx) {
    fail('index.js: ausente no pacote')
  } else {
    const c = idx.content
    // Via 1 — header, mantido.
    if (!c.includes("'X-Integration-Key': key"))
      fail('index.js: header X-Integration-Key não é enviado da variável guardada')
    // A chave vem do config.json exatamente como antes.
    if (!c.includes('cfgHolder.value.integration_key'))
      fail('index.js: chave não vem do campo integration_key do config.json')
    // Via 2 — GET acrescenta integration_key=<chave URL-encoded> na query.
    if (!c.includes("integration_key=' + encodeURIComponent(key)"))
      fail('index.js: GET sem integration_key na query string (via sem header ausente)')
    // Via 3 — POST mescla integration_key no corpo JSON (Object.assign: os
    // campos do chamador prevalecem; a chave nunca sobrescreve o payload).
    if (!c.includes('Object.assign({}, opts.body || {}, { integration_key: key })'))
      fail('index.js: POST sem integration_key mesclado no corpo JSON (via sem header ausente)')
    // Estrutura: GET não envia body; POST manda o corpo mesclado; header em
    // qualquer método; guarda de chave ausente antes do fetch.
    const idxMethod = c.indexOf("const method = opts.method || 'GET'")
    const idxQuery = c.indexOf("integration_key=' + encodeURIComponent(key)")
    const idxBodyMerge = c.indexOf('Object.assign({}, opts.body || {}, { integration_key: key })')
    const idxGuard = c.indexOf('Chave de integração ausente no config.json')
    const idxFetch = c.indexOf('await fetch(')
    if (
      idxMethod === -1 ||
      idxQuery === -1 ||
      idxBodyMerge === -1 ||
      idxGuard === -1 ||
      idxFetch === -1
    )
      fail('index.js: estrutura da api() incompleta (method/query/body/guarda/fetch)')
    else if (
      !(
        idxGuard < idxMethod &&
        idxMethod < idxQuery &&
        idxQuery < idxBodyMerge &&
        idxBodyMerge < idxFetch
      )
    )
      fail(
        'index.js: ordem da api() incorreta (esperava guarda → method → query GET → body POST → fetch)',
      )
    else ok('index.js: chave enviada em três vias (header + query no GET + corpo no POST)')
  }
}

// v0.0.9 — Iniciar.bat: encerra conector antigo em execução ANTES de subir o
// node novo; Parar.bat: encerra TODOS os processos node do conector, inclusive
// os em segundo plano sem janela (mesma rotina PowerShell + PID do lock).
{
  const start = files.find((f) => f.name === 'Iniciar.bat')
  const stop = files.find((f) => f.name === 'Parar.bat')
  if (!start || !stop) {
    if (!start) fail('Iniciar.bat: ausente no pacote')
    if (!stop) fail('Parar.bat: ausente no pacote')
  } else {
    const s = start.content.split('\r\n')
    const p = stop.content.split('\r\n')
    const killNeedles = [
      'set "KILL_TARGET=%~dp0index.js"',
      'Get-CimInstance Win32_Process',
      "name = 'node.exe'",
      'Stop-Process',
      "Contains('index.js')",
      'mhmixx-connector.lock',
    ]
    for (const needle of killNeedles) {
      if (!s.some((l) => l.includes(needle)))
        fail(`Iniciar.bat: rotina de encerramento do conector antigo sem "${needle}"`)
    }
    for (const needle of killNeedles) {
      if (!p.some((l) => l.includes(needle)))
        fail(`Parar.bat: rotina robusta de encerramento sem "${needle}"`)
    }
    // Mensagem pedida quando há processo antigo (só no Iniciar).
    if (!s.some((l) => l.includes('Encerrando conector antigo em execucao...')))
      fail('Iniciar.bat: falta a mensagem "Encerrando conector antigo em execucao..."')
    // No Iniciar, o encerramento vem ANTES de rodar "node index.js".
    const idxKill = s.findIndex((l) => l.includes('set "KILL_TARGET=%~dp0index.js"'))
    const idxRun = s.findIndex((l) => l.includes('node index.js'))
    if (idxKill === -1 || idxRun === -1 || idxKill > idxRun)
      fail('Iniciar.bat: encerramento do conector antigo precisa vir ANTES de "node index.js"')
    // No Parar, o filtro por WINDOWTITLE é redundância e vem DEPOIS da rotina
    // por linha de comando (os processos sem janela morrem primeiro).
    const idxKillP = p.findIndex((l) => l.includes('set "KILL_TARGET=%~dp0index.js"'))
    const idxTitleP = p.findIndex((l) => l.includes('WINDOWTITLE eq MHMIXX'))
    if (idxKillP === -1 || idxTitleP === -1 || idxTitleP < idxKillP)
      fail('Parar.bat: rotina por linha de comando precisa vir ANTES do filtro por WINDOWTITLE')
    if (failures === 0)
      ok('Iniciar.bat encerra conector antigo; Parar.bat mata todo node do conector (v0.0.9)')
  }
}

// v0.0.8 — AutoInicio.bat / RemoverAutoInicio.bat: chave Run do registro.
{
  const auto = files.find((f) => f.name === 'AutoInicio.bat')
  const remove = files.find((f) => f.name === 'RemoverAutoInicio.bat')
  if (!auto || !remove) {
    if (!auto) fail('AutoInicio.bat: ausente no pacote v0.0.8')
    if (!remove) fail('RemoverAutoInicio.bat: ausente no pacote v0.0.8')
  } else {
    const a = auto.content.split('\r\n')
    const r = remove.content.split('\r\n')
    const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
    const RUN_VALUE = 'MHMIXX Conector'
    // AutoInicio: reg add apontando para o Iniciar.bat da pasta.
    for (const needle of [
      `set "RUN_KEY=${RUN_KEY}"`,
      `set "RUN_VALUE=${RUN_VALUE}"`,
      'set "TARGET=%~dp0Iniciar.bat"',
      'reg add "%RUN_KEY%" /v "%RUN_VALUE%" /t REG_SZ /d "\\"%TARGET%\\"" /f',
      'Inicio automatico configurado com sucesso.',
      'Para remover, execute RemoverAutoInicio.bat.',
    ]) {
      if (!a.some((l) => l.includes(needle)))
        fail(`AutoInicio.bat: linha esperada ausente: "${needle}"`)
    }
    // RemoverAutoInicio: reg delete da mesma entrada.
    for (const needle of [
      `set "RUN_KEY=${RUN_KEY}"`,
      `set "RUN_VALUE=${RUN_VALUE}"`,
      'reg delete "%RUN_KEY%" /v "%RUN_VALUE%" /f',
      'Inicio automatico removido com sucesso.',
      'Para configurar de novo, execute AutoInicio.bat.',
    ]) {
      if (!r.some((l) => l.includes(needle)))
        fail(`RemoverAutoInicio.bat: linha esperada ausente: "${needle}"`)
    }
    ok('AutoInicio.bat / RemoverAutoInicio.bat: entrada Run gravada e removida com reg add/delete')
  }
}

// v0.0.7 — NENHUMA dependência NATIVA no package.json do conector: o npm
// install no Windows NUNCA pode exigir compilador C++/Visual Studio
// (node-gyp). Causa real do bug: "qrcode": "^0.2.7" dependia LITERALMENTE de
// "canvas >= 0.4.3 <=1.0.4" e o node-gyp quebrava com
// "gyp ERR! find VS ... missing any VC++ toolset". A MESMA guarda
// (assertNoNativeDependencies + NATIVE_DEPENDENCY_BLOCKLIST) do módulo é
// exercitada aqui, contra o package.json EMBUTIDO no pacote.
{
  const pkg = files.find((f) => f.name === 'package.json')
  if (!pkg) {
    fail('package.json: ausente no pacote')
  } else {
    let parsed
    try {
      parsed = JSON.parse(pkg.content)
    } catch (e) {
      parsed = null
      fail('package.json: JSON inválido: ' + e.message)
    }
    if (parsed) {
      // 1. A guarda do módulo roda e aprova o pacote atual.
      try {
        assertNoNativeDependencies(parsed)
        ok('package.json: sem dependência nativa (guarda assertNoNativeDependencies)')
      } catch (e) {
        fail('package.json: dependência nativa detectada pela guarda: ' + e.message)
      }
      // 2. Varredura independente, seção por seção (defesa em profundidade —
      //    se a guarda do módulo mudar, esta checagem ainda reprova).
      const sections = [
        'dependencies',
        'devDependencies',
        'optionalDependencies',
        'peerDependencies',
      ]
      let nativeFound = false
      for (const section of sections) {
        const deps = parsed[section] || {}
        for (const [name, spec] of Object.entries(deps)) {
          if (NATIVE_DEPENDENCY_BLOCKLIST.includes(name)) {
            fail(
              `package.json: dependência NATIVA "${name}" em "${section}" — exigiria Visual Studio`,
            )
            nativeFound = true
          }
          if (typeof spec === 'string') {
            for (const native of NATIVE_DEPENDENCY_BLOCKLIST) {
              if (spec.includes(native)) {
                fail(
                  `package.json: especificação de "${name}" em "${section}" menciona o nativo "${native}" ("${spec}")`,
                )
                nativeFound = true
              }
            }
          }
        }
      }
      if (!nativeFound) ok('package.json: varredura por seção não encontrou pacote nativo')
      // 3. Causa raiz deste bug: qrcode tem de ser 1.x (JS puro, sem canvas).
      const qr = (parsed.dependencies || {})['qrcode']
      if (!qr) fail('package.json: dependência "qrcode" ausente')
      else if (!/^\^1\./.test(qr))
        fail(`package.json: "qrcode" deveria ser ^1.x (JS puro), veio "${qr}"`)
      else ok('package.json: qrcode ^1.x (JS puro — sem canvas/node-gyp)')
      // 4. Guarda REPROVA um nativo conhecido (prova de que ela funciona).
      try {
        assertNoNativeDependencies({ dependencies: { canvas: '^1.1.6' } })
        fail('guarda: assertNoNativeDependencies NÃO reprovou canvas (guarda inoperante)')
      } catch {
        ok('guarda: assertNoNativeDependencies reprova canvas (comportamento anti-regressão)')
      }
    }
  }
}

// v0.0.7 — Instalar.bat: aviso de conector em execução antes do npm install
// (npm error cleanup EPERM com node.exe rodando em paralelo).
{
  const inst = files.find((f) => f.name === 'Instalar.bat')
  if (!inst) {
    fail('Instalar.bat: ausente no pacote')
  } else {
    const lines = inst.content.split('\r\n')
    const idxCheck = lines.indexOf(':check_running')
    const idxNpm = lines.findIndex((l) => l.includes('call npm install'))
    if (idxCheck === -1)
      fail('Instalar.bat: falta a checagem :check_running do conector em execução')
    else if (idxNpm === -1) fail('Instalar.bat: falta npm install')
    else if (idxCheck > idxNpm)
      fail('Instalar.bat: :check_running precisa vir ANTES do npm install')
    else if (!lines.some((l) => l.includes('WINDOWTITLE eq MHMIXX')))
      fail('Instalar.bat: detecção do conector pelo WINDOWTITLE ausente')
    else if (!lines.includes('if errorlevel 1 goto install_deps'))
      fail('Instalar.bat: sem conector rodando, deve seguir direto para :install_deps')
    else ok('Instalar.bat: aviso de conector em execução antes do npm install')
    if (!lines.some((l) => l.includes('Parar.bat')))
      fail('Instalar.bat: aviso deveria mencionar Parar.bat')
  }
}

// v0.0.6 — QR Code como IMAGEM no navegador (qrcode.html com PNG base64, aberto
// com "start qrcode.html"), NUNCA em ASCII no conector.log (o stdout É o log);
// dependência "qrcode" no package.json do conector (qrcode-terminal removido);
// cliente HTTP falha LOCALMENTE se a chave estiver ausente (o 401 real era
// "header X-Integration-Key ausente" — processo antigo sem chave).
{
  const idx = files.find((f) => f.name === 'index.js')
  const pkg = files.find((f) => f.name === 'package.json')
  if (!idx) {
    fail('index.js: ausente no pacote')
  } else {
    const c = idx.content
    const qrNeedles = [
      "require('qrcode')",
      'qrcode.toDataURL(qr',
      "path.join(ROOT, 'qrcode.html')",
      'spawnSync(\'start "" "\' + QR_HTML_PATH + \'"\'',
      '<meta http-equiv="refresh" content="70">',
      'Escaneie com o celular: <strong>WhatsApp &gt; Aparelhos conectados &gt; Conectar aparelho</strong>',
      'Escaneie com o celular: WhatsApp > Aparelhos conectados > Conectar aparelho.',
    ]
    for (const needle of qrNeedles) {
      if (!c.includes(needle)) fail(`index.js: QR em janela do navegador sem ${needle}`)
    }
    if (c.includes("require('qrcode-terminal')") || c.includes('qrcode.generate'))
      fail('index.js: QR em ASCII ainda presente (qrcode-terminal/qrcode.generate)')
    else ok('index.js: QR sai como imagem no navegador (nunca ASCII no conector.log)')
    if (qrNeedles.every((n) => c.includes(n)))
      ok('index.js: qrcode.html gravado e aberto via start (navegador padrão)')
    // O evento qr não imprime mais os blocos ASCII no stdout.
    const idxQrEvent = c.indexOf("client.on('qr'")
    if (idxQrEvent === -1) fail("index.js: evento 'qr' ausente")
    else {
      const seg = c.slice(idxQrEvent, idxQrEvent + 400)
      if (/qrcode\.generate|qrcodeTerminal/.test(seg))
        fail("index.js: handler do evento 'qr' ainda imprime ASCII")
      else ok("index.js: evento 'qr' grava qrcode.html e abre no navegador")
    }
    // Cliente HTTP: chave ausente falha localmente ANTES do fetch.
    const idxGuard = c.indexOf('Chave de integração ausente no config.json')
    const idxFetch = c.indexOf('await fetch(')
    if (idxGuard === -1) fail('index.js: guarda de chave ausente no cliente HTTP')
    else if (idxGuard > idxFetch) fail('index.js: guarda de chave DEVE vir antes do fetch')
    else if (!c.includes("'X-Integration-Key': key"))
      fail('index.js: header X-Integration-Key não é enviado da variável guardada')
    else ok('index.js: chamadas nunca viajam sem o header X-Integration-Key')
    // package.json do conector: qrcode entra (versão 1.x, JS puro — o 0.2.x
    // dependia de "canvas", módulo nativo), qrcode-terminal sai.
    if (!pkg) fail('package.json: ausente no pacote')
    else {
      const deps = JSON.parse(pkg.content).dependencies || {}
      if (!deps['qrcode']) fail('package.json: dependência "qrcode" ausente')
      else if (!/^\^1\./.test(deps['qrcode']))
        fail(`package.json: "qrcode" deveria ser ^1.x (JS puro), veio "${deps['qrcode']}"`)
      else if (deps['qrcode-terminal'])
        fail('package.json: "qrcode-terminal" deveria sair das dependências')
      else ok('package.json: dependência "qrcode" ^1.x presente (sem qrcode-terminal, sem canvas)')
    }
  }
}

// Regras dos .bat: fluxo goto (sem blocos), checagem do Node, log com data/hora,
// e término SEMPRE com pause — a janela nunca fecha sem mostrar o motivo.
for (const name of BAT_NAMES) {
  const bat = files.find((f) => f.name === name)
  if (!bat) {
    fail(`${name}: ausente no pacote`)
    continue
  }
  const lines = bat.content.split('\r\n')
  const must = ['where node >nul 2>nul', 'chcp 65001 >nul']
  // RemoverAutoInicio.bat só mexe no registro — não executa Node nem precisa da
  // checagem de versão; AutoInicio.bat roda node --version (como os demais).
  if (name !== 'Parar.bat' && name !== 'RemoverAutoInicio.bat') {
    must.push(NODE_FOR_F_LINE)
  }
  for (const m of must) {
    if (!lines.includes(m)) fail(`${name}: linha esperada ausente: "${m}"`)
  }
  const logName = LOG_BY_BAT[name]
  if (!lines.some((l) => l.includes(`set "LOGFILE=%~dp0${logName}"`)))
    fail(`${name}: log deveria se chamar ${logName}`)
  if (!lines.some((l) => l.startsWith(':log')))
    fail(`${name}: falta rotina de log :log com data/hora`)
  if (name === 'Instalar.bat' && !lines.some((l) => l.includes('call npm install')))
    fail(`${name}: falta npm install`)
  if (
    name === 'Configurar-Inicio-Automatico.bat' &&
    !lines.some((l) => l.includes('CreateShortcut'))
  )
    fail(`${name}: falta criação do atalho de início automático`)
}

// v0.0.4 — o npm install NUNCA baixa o Chrome (o postinstall do puppeteer
// abortava o npm install inteiro quando o cache do Chrome existia sem o
// chrome.exe: "All providers failed for chrome ... executable ... is missing").
{
  const inst = files.find((f) => f.name === 'Instalar.bat')
  if (!inst) {
    fail('Instalar.bat: ausente no pacote')
  } else {
    const lines = inst.content.split('\r\n')
    const idxNpm = lines.findIndex((l) => l.includes('call npm install'))
    for (const skip of [
      'set "PUPPETEER_SKIP_DOWNLOAD=1"',
      'set "PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=1"',
    ]) {
      const i = lines.indexOf(skip)
      if (i === -1) fail(`Instalar.bat: falta "${skip}"`)
      else if (i > idxNpm)
        fail(`Instalar.bat: "${skip}" precisa vir ANTES do npm install (postinstall)`)
      else ok(`Instalar.bat: ${skip} antes do npm install`)
    }
    // Rotina de limpeza de cache corrompido: entre o rótulo :install_chrome e o
    // download do Chrome, detectar pasta sem chrome.exe e removê-la.
    const idxLabel = lines.indexOf(':install_chrome')
    const idxDl = lines.indexOf('call npx puppeteer browsers install chrome >> "%LOGFILE%" 2>&1')
    if (idxLabel === -1 || idxDl === -1) {
      fail('Instalar.bat: etapa :install_chrome do Chrome incompleta')
    } else {
      const seg = lines.slice(idxLabel, idxDl)
      const checks = [
        ['%USERPROFILE%\\.cache\\puppeteer\\chrome', 'caminho base do cache do Chrome'],
        ['dir /b /ad', 'detecção da pasta da versão no cache'],
        ['findstr /r', 'filtro das pastas win64-*'],
        [
          'if exist "%CHROME_CACHE_DIR%\\chrome-win64\\chrome.exe" goto chrome_cache_ok',
          'checagem do chrome.exe',
        ],
        ['rmdir /s /q "%CHROME_CACHE_DIR%"', 'remoção do cache corrompido'],
        [':chrome_cache_ok', 'rótulo de continuação após a limpeza'],
      ]
      for (const [needle, what] of checks) {
        if (!seg.some((l) => l.includes(needle)) && !seg.includes(needle))
          fail(`Instalar.bat: limpeza de cache corrompido sem ${what}`)
      }
      const idxRmdir = lines.indexOf('rmdir /s /q "%CHROME_CACHE_DIR%"')
      if (idxRmdir < idxLabel || idxRmdir > idxDl)
        fail('Instalar.bat: rmdir do cache fora da etapa :install_chrome')
      else ok('Instalar.bat: limpeza de cache corrompido antes do download do Chrome')
      // Nenhum bloco entre parênteses na rotina (fluxo goto/rótulos).
      for (const l of seg) {
        const t = l.trim()
        if (t !== '' && (/\(\s*$/.test(t) || /^\s*\)/.test(t)))
          fail(`Instalar.bat: bloco entre parênteses na etapa do Chrome: "${t}"`)
      }
    }
  }
}
{
  const inst = files.find((f) => f.name === 'Instalar.bat')
  if (inst && inst.content.includes('echo [ERRO] Node.js nao encontrado neste computador.'))
    ok('Instalar.bat: mensagem de Node ausente intacta')
  else fail('Instalar.bat: mensagem de Node ausente não encontrada')
  if (inst && inst.content.includes('https://nodejs.org/pt-br'))
    ok('Instalar.bat: link do nodejs.org/pt-br presente')
  else fail('Instalar.bat: link do nodejs.org/pt-br ausente')
}

// config.json parseável e com a chave embutida
{
  const cfg = files.find((f) => f.name === 'config.json')
  if (!cfg) fail('config.json: ausente apesar de chave informada')
  else {
    try {
      const parsed = JSON.parse(cfg.content)
      if (parsed.integration_key !== KEY) fail('config.json: chave embutida divergente')
      else if (parsed.server_url !== 'https://mhmixx.goskip.app')
        fail('config.json: URL com barra final')
      else ok('config.json: JSON válido com URL e chave embutidas')
    } catch (e) {
      fail('config.json: JSON inválido: ' + e.message)
    }
  }
}

// Sem chave: config.json NÃO vem no pacote (comportamento preservado)
const noKey = buildConnectorFiles(SERVER_URL)
if (noKey.some((f) => f.name === 'config.json')) fail('sem chave: config.json não deveria existir')
else ok('sem chave: pacote vem sem config.json (comportamento preservado)')

// --- Monta o ZIP e EXTRAIR byte a byte conferindo CRC -------------------------
const blob = createZip(files)
const zipBuf = Buffer.from(await blob.arrayBuffer())
console.log('\nZIP montado: ' + zipBuf.length + ' bytes')

const extracted = []
{
  let pos = 0
  let count = 0
  while (pos + 4 <= zipBuf.length && zipBuf.readUInt32LE(pos) === 0x04034b50) {
    const method = zipBuf.readUInt16LE(pos + 8)
    const crcStored = zipBuf.readUInt32LE(pos + 14)
    const size = zipBuf.readUInt32LE(pos + 18)
    const nameLen = zipBuf.readUInt16LE(pos + 26)
    const extraLen = zipBuf.readUInt16LE(pos + 28)
    const name = zipBuf.toString('utf8', pos + 30, pos + 30 + nameLen)
    const dataStart = pos + 30 + nameLen + extraLen
    const data = zipBuf.subarray(dataStart, dataStart + size)
    if (method !== 0 && method !== 8)
      fail(`${name}: método ${method}, esperava STORE (0) ou DEFLATE (8)`)
    const crcActual = crc32(data)
    if (crcActual !== crcStored) fail(`${name}: CRC diverge (stored ${crcStored} x ${crcActual})`)
    extracted.push({ name, content: Buffer.from(data).toString('utf8') })
    pos = dataStart + size
    count++
  }
  if (count !== files.length) fail(`ZIP: ${count} entradas, esperava ${files.length}`)
  else ok(`ZIP: ${count} entradas extraídas com CRC32 conferido`)
}

// --- Revalida os bytes EXTRAÍDOS (como se fosse no Windows) -------------------
console.log('\nConteúdo dos arquivos EXTRAÍDOS do ZIP:')
for (const f of extracted) {
  const before = failures
  validateContent(f.name, f.content)
  const original = files.find((o) => o.name === f.name)
  if (original && original.content !== f.content)
    fail(`${f.name}: conteúdo extraído difere do gerado`)
  if (failures === before) ok(f.name + ' (extraído)')
}

console.log(failures === 0 ? '\nTUDO OK' : `\n${failures} FALHA(S)`)
process.exit(failures === 0 ? 0 : 1)
