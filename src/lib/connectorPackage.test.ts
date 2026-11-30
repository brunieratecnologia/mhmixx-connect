// Teste de QA: regras críticas dos .bat do pacote do conector v0.0.11.
// v0.0.10 (mantido na v0.0.11): a chave de integração viaja em TRÊS vias em
// TODA chamada ao servidor — header X-Integration-Key (como antes), query
// string integration_key (GET) e campo integration_key do corpo JSON (POST).
// O servidor registrava 401 "chave ausente" mesmo com o conector carregando
// a chave de 64 caracteres do config.json: forte indício de que algo no
// trajeto até o Skip Cloud remove o header personalizado — com a chave também
// no corpo/URL, a autenticação deixa de depender dele.
// v0.0.9: o Iniciar.bat encerra automaticamente QUALQUER conector antigo em
// execução antes de subir o node novo (PowerShell matando todo node.exe cuja
// linha de comando contenha o caminho do conector terminando em index.js, além
// do PID gravado no lock %TEMP%\mhmixx-connector.lock) — o processo fantasma de
// versões antigas continuava batendo heartbeat 401 no servidor mesmo depois de
// o usuário extrair o pacote novo. O Parar.bat usa a MESMA rotina: encerra TODOS
// os processos node do conector, inclusive os em segundo plano sem janela (o
// filtro por WINDOWTITLE nunca os viu). Servidor: heartbeat/pending/reserve/
// result aceitam a chave vindas de header, body JSON ou query param.
// v0.0.3: Instalar.bat baixa o Chrome do Puppeteer (npx puppeteer browsers install
// chrome) — sem isso o conector falhava com "Could not find Chrome"; o index.js
// tem rede de segurança (ensureChrome) e diagnóstico claro de chave (401 x ausente).
// v0.0.4: o npm install NUNCA baixa o Chrome (PUPPETEER_SKIP_DOWNLOAD=1 e
// PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=1 definidos antes do npm install) — o
// postinstall do puppeteer abortava o npm install inteiro quando o cache do
// Chrome existia sem o chrome.exe ("All providers failed for chrome ... The
// browser folder ... exists but the executable ... is missing"). A etapa
// :install_chrome passa a detectar e remover o cache corrompido antes de
// baixar (rmdir /s /q), com fluxo 100% goto/rótulos (sem blocos).
// v0.0.5: após "Chrome baixado com sucesso" o whatsapp-web.js ainda falhava com
// "Could not find Chrome (ver. 146.0.7680.31)" — o puppeteer procura uma versão
// FIXA e o download pode trazer outra. O index.js passa a LOCALIZAR o chrome.exe
// explicitamente no cache (findChromeExecutable: varre %USERPROFILE%\.cache\
// puppeteer\chrome\win64-* e escolhe o executável mais recente) e passá-lo como
// executablePath no launch; sem Chrome no cache, o Microsoft Edge instalado é
// aceito como fallback antes de qualquer download novo.
// v0.0.6: o QR sai como IMAGEM no navegador (qrcode.html com PNG base64 +
// "start qrcode.html") — NUNCA mais em ASCII no conector.log (o stdout É o log);
// qrcode entra como dependência do pacote (qrcode-terminal sai); o cliente HTTP
// do index.js falha LOCALMENTE quando a chave está ausente/vazia (o 401 real do
// usuário era "header X-Integration-Key ausente" — processo antigo sem chave).
// v0.0.11: whatsapp-web.js ^1.34.8 no package.json do pacote — correção do erro
// "No LID for user" do WhatsApp (resolução de LID dos novos IDs de usuário).
// Pacote do conector na versão 0.0.11 (APP_VERSION / package.json / LEIA-ME).
// v0.0.7: o npm install do pacote NUNCA exige compilador C++/Visual Studio —
// nenhuma dependência nativa (canvas, sharp, sqlite3 etc.) pode entrar no
// package.json embutido (qrcode ^0.2.7 puxava canvas via node-gyp); e o
// Instalar.bat avisa antes de instalar quando o conector está em execução
// (npm error cleanup EPERM com node.exe rodando em paralelo).
// Espelha a validação do pacote, mas usando o runner de testes do projeto:
//  - NENHUM parêntese em linha de echo nem bloco multilinha if/for (a causa real
//    de ". foi inesperado neste momento." — parênteses em `for /f ... in ('cmd')`
//    e no PowerShell são sintaxe OBRIGATÓRIA e ficam);
//  - todo .bat termina com "exit /b" e tem pause — nunca fecha sem mostrar o motivo;
//  - cada .bat grava log com data/hora (rotina :log + LOGFILE);
//  - CRLF puro, ASCII, sem BOM, chcp 65001, where node, nodejs.org/pt-br.
import { describe, it, expect } from 'vitest'
// Vitest já está no projeto (usado pelos testes de QA do template).
import {
  buildConnectorFiles,
  assertNoNativeDependencies,
  isStoredHash,
  NATIVE_DEPENDENCY_BLOCKLIST,
} from './connectorPackage'

const BAT_LOG = {
  'Instalar.bat': 'instalacao.log',
  'Iniciar.bat': 'conector.log',
  'Parar.bat': 'parar.log',
  'Configurar-Inicio-Automatico.bat': 'inicio-automatico.log',
  'AutoInicio.bat': 'autoinicio.log',
  'RemoverAutoInicio.bat': 'remover-autoinicio.log',
}
const BAT_NAMES = Object.keys(BAT_LOG)
// RemoverAutoInicio.bat só mexe no registro — não executa Node.
const BAT_WITH_NODE = BAT_NAMES.filter((n) => n !== 'RemoverAutoInicio.bat' && n !== 'Parar.bat')
const NODE_FOR_F_LINE =
  'for /f "tokens=1,2 delims=v." %%A in (\'node --version\') do set /a NODE_MAJOR=%%A*1000+%%B'

function batLines(name: string, content: string): string[] {
  return content.split('\r\n')
}

describe('pacote do conector — scripts .bat', () => {
  const files = buildConnectorFiles('https://mhmixx.goskip.app/', 'chave-de-teste-0123456789abcdef')

  it('gera exatamente 9 arquivos (v0.0.8: + AutoInicio.bat e RemoverAutoInicio.bat)', () => {
    expect(files).toHaveLength(9)
    expect(files.map((f) => f.name).sort()).toEqual(
      [
        'AutoInicio.bat',
        'Configurar-Inicio-Automatico.bat',
        'Instalar.bat',
        'Iniciar.bat',
        'LEIA-ME.txt',
        'RemoverAutoInicio.bat',
        'config.json',
        'index.js',
        'package.json',
      ].sort(),
    )
  })

  it('config.json vem com a chave e a URL embutidas', () => {
    const cfg = JSON.parse(files.find((f) => f.name === 'config.json')!.content)
    expect(cfg.integration_key).toBe('chave-de-teste-0123456789abcdef')
    expect(cfg.server_url).toBe('https://mhmixx.goskip.app')
  })

  it.each(BAT_NAMES)('%s: sem parêntese em echo/bloco, CRLF puro, ASCII, sem BOM', (name) => {
    const content = files.find((f) => f.name === name)!.content
    const lines = content.split('\r\n')
    for (const line of lines) {
      const t = line.trim()
      if (/^@?echo\b/i.test(t)) expect(/[()]/.test(t)).toBe(false)
      expect(/\(\s*$/.test(t)).toBe(false)
      expect(/^\s*\)/.test(t)).toBe(false)
    }
    expect(/\r?\n/.test(content.replace(/\r\n/g, ''))).toBe(false)
    expect(content).not.toMatch(/[^\x20-\x7E\r\n]/)
    expect(content.charCodeAt(0)).not.toBe(0xfeff)
  })

  it.each(BAT_NAMES)('%s: sempre termina com pause — nunca fecha sem mostrar o motivo', (name) => {
    const lines = batLines(name, files.find((f) => f.name === name)!.content)
    const nonEmpty = lines.filter((l) => l !== '')
    expect(nonEmpty[nonEmpty.length - 1]).toBe('exit /b 0')
    expect(nonEmpty.some((l) => l === 'pause')).toBe(true)
  })

  it.each(BAT_NAMES)('%s: grava log com data/hora (rotina :log)', (name) => {
    const lines = batLines(name, files.find((f) => f.name === name)!.content)
    const nonEmpty = lines.filter((l) => l !== '')
    expect(nonEmpty.some((l) => l.startsWith(':log'))).toBe(true)
    expect(nonEmpty.some((l) => l.includes('LOGFILE='))).toBe(true)
    expect(nonEmpty.some((l) => l.includes('%DATE%') && l.includes('%TIME%'))).toBe(true)
    expect(lines.some((l) => l.includes(`set "LOGFILE=%~dp0${BAT_LOG[name]}"`))).toBe(true)
  })

  it.each(BAT_WITH_NODE)(
    '%s: checa Node com where node + versao >= 18 e aponta nodejs.org/pt-br',
    (name) => {
      const lines = batLines(name, files.find((f) => f.name === name)!.content)
      expect(lines).toContain('where node >nul 2>nul')
      expect(lines).toContain(NODE_FOR_F_LINE)
      expect(lines.some((l) => l.includes('https://nodejs.org/pt-br'))).toBe(true)
    },
  )

  it('AutoInicio.bat v0.0.9: grava entrada Run em HKCU apontando para o Iniciar.bat', () => {
    const lines = batLines(
      'AutoInicio.bat',
      files.find((f) => f.name === 'AutoInicio.bat')!.content,
    )
    expect(lines).toContain('set "RUN_KEY=HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"')
    expect(lines).toContain('set "RUN_VALUE=MHMIXX Conector"')
    expect(lines).toContain('set "TARGET=%~dp0Iniciar.bat"')
    expect(lines).toContain(
      'reg add "%RUN_KEY%" /v "%RUN_VALUE%" /t REG_SZ /d "\\"%TARGET%\\"" /f >> "%LOGFILE%" 2>&1',
    )
    // Fluxo goto/rótulos, mensagem de sucesso e orientação de remoção.
    expect(lines).toContain('goto reg_ok')
    expect(lines).toContain(':reg_fail')
    expect(lines).toContain('echo Inicio automatico configurado com sucesso.')
    expect(lines).toContain('echo Para remover, execute RemoverAutoInicio.bat.')
    expect(
      lines.some((l) =>
        l.includes(
          'echo [AVISO] Dependencias ainda nao instaladas. Execute o Instalar.bat primeiro,',
        ),
      ),
    ).toBe(true)
  })

  it('RemoverAutoInicio.bat v0.0.9: remove a entrada Run e confirma', () => {
    const lines = batLines(
      'RemoverAutoInicio.bat',
      files.find((f) => f.name === 'RemoverAutoInicio.bat')!.content,
    )
    expect(lines).toContain('set "RUN_KEY=HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"')
    expect(lines).toContain('reg delete "%RUN_KEY%" /v "%RUN_VALUE%" /f >> "%LOGFILE%" 2>&1')
    expect(lines).toContain('goto reg_removed')
    expect(lines).toContain(':reg_missing')
    expect(lines).toContain('echo Inicio automatico removido com sucesso.')
    expect(lines).toContain('echo Para configurar de novo, execute AutoInicio.bat.')
  })

  it('Instalar.bat: mantem mensagens de erro conhecidas e npm install com log', () => {
    const lines = batLines('Instalar.bat', files.find((f) => f.name === 'Instalar.bat')!.content)
    expect(lines).toContain('echo [ERRO] Node.js nao encontrado neste computador.')
    expect(lines.some((l) => l.includes('call npm install'))).toBe(true)
    expect(lines.some((l) => l.includes('>> "%LOGFILE%" 2>&1'))).toBe(true)
  })

  it('Iniciar.bat: roda node index.js com log e mostra erro quando sai com falha', () => {
    const lines = batLines('Iniciar.bat', files.find((f) => f.name === 'Iniciar.bat')!.content)
    expect(lines).toContain('node index.js >> "%LOGFILE%" 2>&1')
    expect(lines.some((l) => l.includes('NODE_EXIT'))).toBe(true)
    expect(
      lines.some((l) => l.includes('[ERRO] O conector foi encerrado de forma inesperada.')),
    ).toBe(true)
  })

  it('Instalar.bat: baixa o Chrome do Puppeteer com feedback na tela e no log', () => {
    const lines = batLines('Instalar.bat', files.find((f) => f.name === 'Instalar.bat')!.content)
    expect(lines).toContain('call npx puppeteer browsers install chrome >> "%LOGFILE%" 2>&1')
    // Fluxo de rotulo (sem bloco entre parenteses) e erro dedicado a etapa do Chrome.
    expect(lines).toContain('goto install_chrome')
    expect(lines).toContain(':install_chrome')
    expect(lines).toContain(':chrome_fail')
    expect(lines).toContain('if errorlevel 1 goto chrome_fail')
    expect(lines.some((l) => l.includes('Chrome'))).toBe(true)
  })

  it('Instalar.bat: npm install roda com skip de download do Chrome definido ANTES', () => {
    const lines = batLines('Instalar.bat', files.find((f) => f.name === 'Instalar.bat')!.content)
    const idxSkip = lines.indexOf('set "PUPPETEER_SKIP_DOWNLOAD=1"')
    const idxSkipChromium = lines.indexOf('set "PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=1"')
    const idxNpm = lines.findIndex((l) => l.includes('call npm install'))
    expect(idxSkip).toBeGreaterThan(-1)
    expect(idxSkipChromium).toBeGreaterThan(-1)
    expect(idxNpm).toBeGreaterThan(-1)
    // Os dois skips têm de vir antes do npm install — sem isso o postinstall
    // do puppeteer tenta baixar o Chrome e aborta o npm install (bug real).
    expect(idxSkip).toBeLessThan(idxNpm)
    expect(idxSkipChromium).toBeLessThan(idxNpm)
  })

  it('Instalar.bat: etapa do Chrome detecta e remove cache corrompido antes de baixar', () => {
    const lines = batLines('Instalar.bat', files.find((f) => f.name === 'Instalar.bat')!.content)
    const idxChrome = lines.indexOf(':install_chrome')
    const idxDownload = lines.indexOf(
      'call npx puppeteer browsers install chrome >> "%LOGFILE%" 2>&1',
    )
    expect(idxChrome).toBeGreaterThan(-1)
    expect(idxDownload).toBeGreaterThan(idxChrome)
    // Caminho base do cache do Chrome do Puppeteer.
    expect(lines.some((l) => l.includes('%USERPROFILE%\\.cache\\puppeteer\\chrome'))).toBe(true)
    // Detecta a pasta da versão (dir + findstr) e checa o chrome.exe dentro dela.
    expect(
      lines.some(
        (l) => l.startsWith('for /f') && l.includes('dir /b /ad') && l.includes('findstr /r'),
      ),
    ).toBe(true)
    expect(lines).toContain(
      'if exist "%CHROME_CACHE_DIR%\\chrome-win64\\chrome.exe" goto chrome_cache_ok',
    )
    // Pasta sem o executável é removida antes do download (rmdir /s /q).
    expect(lines).toContain('rmdir /s /q "%CHROME_CACHE_DIR%"')
    // A limpeza acontece entre o rótulo e o download — nunca depois.
    const idxRmdir = lines.indexOf('rmdir /s /q "%CHROME_CACHE_DIR%"')
    expect(idxRmdir).toBeGreaterThan(idxChrome)
    expect(idxRmdir).toBeLessThan(idxDownload)
    // Fluxo por rótulos: sem nenhum bloco entre parênteses na rotina.
    for (const l of lines.slice(idxChrome, idxDownload)) {
      const t = l.trim()
      if (t !== '') {
        expect(/\(\s*$/.test(t)).toBe(false)
        expect(/^\s*\)/.test(t)).toBe(false)
      }
    }
    expect(lines).toContain(':chrome_cache_ok')
  })

  it('index.js: rede de seguranca do Chrome + diagnostico de chave sem expor o valor', () => {
    const index = files.find((f) => f.name === 'index.js')!.content
    // Chrome garantido antes do WhatsApp iniciar e com retry no initialize.
    expect(index).toContain('ensureChrome()')
    expect(index).toContain('npx puppeteer browsers install chrome')
    expect(index).toContain('Could not find Chrome')
    // Diagnostico distingue chave ausente no config.json de chave rejeitada (401).
    expect(index).toContain('Chave de integração carregada de')
    expect(index).toContain('AVISO: chave de integração AUSENTE no config.json')
    expect(index).toContain('chave de integração REJEITADA pelo servidor (HTTP 401)')
    // A chave em si NUNCA vai para o log (nem trecho dela).
    expect(index).not.toMatch(/console\.(log|warn|error)\([^)]*integration_key/)
    expect(index).toMatch(/APP_VERSION = '0\.0\.11'/)
  })

  it('index.js v0.0.9+: a chave viaja em TRÊS vias — header, query (GET) e corpo (POST)', () => {
    const index = files.find((f) => f.name === 'index.js')!.content
    // Via 1 — header, mantido por redundância.
    expect(index).toContain("'X-Integration-Key': key")
    // A chave vem do config.json exatamente como antes (não é outro valor).
    expect(index).toContain('cfgHolder.value.integration_key')
    // Via 2 — GET leva integration_key=<chave URL-encoded> na query string.
    expect(index).toContain("integration_key=' + encodeURIComponent(key)")
    // Via 3 — POST mescla integration_key no corpo JSON (Object.assign: os
    // campos do chamador prevalecem, a chave nunca sobrescreve payload).
    expect(index).toContain('Object.assign({}, opts.body || {}, { integration_key: key })')
    // Estrutura da api(): GET acrescenta na query e NÃO envia body; POST manda
    // o corpo mesclado. O header continua indo em qualquer método.
    expect(index).toContain("const method = opts.method || 'GET'")
    const idxMethod = index.indexOf("const method = opts.method || 'GET'")
    const idxQuery = index.indexOf("integration_key=' + encodeURIComponent(key)")
    const idxBodyMerge = index.indexOf(
      'Object.assign({}, opts.body || {}, { integration_key: key })',
    )
    const idxFetch = index.indexOf('await fetch(')
    expect(idxMethod).toBeGreaterThan(-1)
    expect(idxQuery).toBeGreaterThan(idxMethod)
    expect(idxBodyMerge).toBeGreaterThan(idxQuery)
    expect(idxFetch).toBeGreaterThan(idxBodyMerge)
    // Guarda de chave ausente continua ANTES de qualquer fetch (v0.0.6).
    const idxGuard = index.indexOf('Chave de integração ausente no config.json')
    expect(idxGuard).toBeGreaterThan(-1)
    expect(idxGuard).toBeLessThan(idxFetch)
  })

  it('index.js v0.0.6: QR Code abre como IMAGEM no navegador, nunca ASCII no log', () => {
    const index = files.find((f) => f.name === 'index.js')!.content
    // Gera PNG em base64 com o pacote qrcode e grava qrcode.html na pasta.
    expect(index).toContain("require('qrcode')")
    expect(index).toContain('qrcode.toDataURL(qr')
    expect(index).toContain("path.join(ROOT, 'qrcode.html')")
    expect(index).toContain(
      'Escaneie com o celular: <strong>WhatsApp &gt; Aparelhos conectados &gt; Conectar aparelho</strong>',
    )
    // Abre no navegador padrão do Windows via start (só na primeira vez; depois
    // a página se atualiza sozinha com o meta refresh).
    expect(index).toContain('spawnSync(\'start "" "\' + QR_HTML_PATH + \'"\'')
    expect(index).toContain('qrWindowOpened')
    expect(index).toContain('<meta http-equiv="refresh" content="70">')
    // O evento qr NÃO imprime mais o ASCII do qrcode-terminal no log.
    expect(index).not.toContain("require('qrcode-terminal')")
    expect(index).not.toContain('qrcode.generate')
    // A instrucao em texto tambem aparece no terminal (sem blocos ASCII).
    expect(index).toContain(
      'Escaneie com o celular: WhatsApp > Aparelhos conectados > Conectar aparelho.',
    )
  })

  it('index.js v0.0.6: cliente HTTP nunca viaja sem a chave (o 401 real era header ausente)', () => {
    const index = files.find((f) => f.name === 'index.js')!.content
    // Header sempre presente com o valor do config.json.
    expect(index).toContain("'X-Integration-Key': key")
    // Chave ausente/vazia falha LOCALMENTE, antes do fetch — não vira 401 no
    // servidor com "header ausente" (o sintoma real das últimas tentativas).
    expect(index).toContain('Chave de integração ausente no config.json')
    const idxGuard = index.indexOf('Chave de integração ausente no config.json')
    const idxFetch = index.indexOf('await fetch(')
    expect(idxGuard).toBeGreaterThan(-1)
    expect(idxGuard).toBeLessThan(idxFetch)
  })

  it('index.js v0.0.5: localiza o chrome.exe explicitamente e o passa no executablePath do launch', () => {
    const index = files.find((f) => f.name === 'index.js')!.content
    // Varredura do cache do Puppeteer em busca do executável (qualquer versão).
    expect(index).toContain('function findChromeExecutable()')
    expect(index).toContain("path.join(base, e.name, 'chrome-win64', 'chrome.exe')")
    // O caminho resolvido entra EXPLICITAMENTE no puppeteer.launch — nunca
    // confiar só na resolução de versão fixa interna (fonte do "Could not find
    // Chrome" mesmo após o download bem-sucedido).
    expect(index).toContain('puppeteerOpts.executablePath = chromePath')
    // Ordem: caminho do cache → resolução oficial → Edge → download.
    const idxFind = index.indexOf('function findChromeExecutable()')
    const idxEdge = index.indexOf('function findEdgeExecutable()')
    const idxDownload = index.indexOf("'npx puppeteer browsers install chrome'")
    expect(idxFind).toBeGreaterThan(-1)
    expect(idxEdge).toBeGreaterThan(idxFind)
    expect(idxDownload).toBeGreaterThan(idxEdge)
  })

  it('index.js v0.0.5: Microsoft Edge instalado é aceito como fallback antes de baixar o Chrome', () => {
    const index = files.find((f) => f.name === 'index.js')!.content
    expect(index).toContain('function findEdgeExecutable()')
    // Caminhos padrão de instalação do Edge + consulta ao registro (App Paths).
    expect(index).toContain("'Microsoft', 'Edge', 'Application', 'msedge.exe'")
    expect(index).toContain('App Paths\\\\msedge.exe')
    // O fallback roda ANTES do download (evita baixar ~150 MB à toa) e o
    // download continua sendo a última rede de segurança.
    const idxEdgeUse = index.indexOf('findEdgeExecutable()')
    const idxDownload = index.indexOf("'npx puppeteer browsers install chrome'")
    expect(idxEdgeUse).toBeGreaterThan(-1)
    expect(idxDownload).toBeGreaterThan(idxEdgeUse)
    expect(index).toContain('Usando o Microsoft Edge instalado como alternativa')
  })

  it('index.js: ensureChrome limpa cache corrompido ANTES de baixar e chama o CLI sem perder o argumento', () => {
    const index = files.find((f) => f.name === 'index.js')!.content
    // A rotina de limpeza existe e roda antes do download (ordem garantida).
    const idxCleanup = index.indexOf('removeCorruptedChromeCache()')
    const idxDownload = index.lastIndexOf("'npx puppeteer browsers install chrome'")
    expect(idxCleanup).toBeGreaterThan(-1)
    expect(idxDownload).toBeGreaterThan(idxCleanup)
    // Detecta pastas win64-* sem chrome.exe e remove recursivamente (fs.rmSync).
    expect(index).toContain("path.join(os.homedir(), '.cache', 'puppeteer', 'chrome')")
    expect(index).toContain('/^win64-/')
    expect(index).toContain("path.join(dir, 'chrome-win64', 'chrome.exe')")
    expect(index).toContain('fs.rmSync(dir, { recursive: true, force: true })')
    // O download NÃO pode usar array de args + shell:true (DEP0190: o argumento
    // "chrome" se perdia e o CLI do puppeteer imprimia só a ajuda).
    expect(index).not.toMatch(/spawnSync\(\s*'npx',\s*\[/)
    expect(index).not.toContain('DEP0190')
    // Comando em string única: o argumento chega intacto.
    expect(index).toContain("'npx puppeteer browsers install chrome'")
  })

  it('index.js: a versão do cabeçalho do log é a mesma do package.json e do LEIA-ME', () => {
    const index = files.find((f) => f.name === 'index.js')!.content
    const pkg = JSON.parse(files.find((f) => f.name === 'package.json')!.content)
    const readme = files.find((f) => f.name === 'LEIA-ME.txt')!.content
    const v = index.match(/APP_VERSION = '([0-9.]+)'/)?.[1]
    expect(v).toBe('0.0.11')
    expect(pkg.version).toBe(v)
    expect(readme).toContain('v' + v)
    // Cabeçalho impresso no log usa a constante (sem versão crava à mão).
    expect(index).toContain("'MHMIXX CONNECT — Conector Local WhatsApp v' + APP_VERSION")
    // package.json do conector: qrcode entra, qrcode-terminal sai.
    expect(pkg.dependencies['qrcode']).toBeTruthy()
    expect(pkg.dependencies['qrcode-terminal']).toBeUndefined()
  })

  it('package.json v0.0.9: NENHUMA dependência nativa no pacote — npm install nunca exige Visual Studio', () => {
    const pkg = JSON.parse(files.find((f) => f.name === 'package.json')!.content)
    // Pacotes NATIVOS conhecidos (compilam via node-gyp — exigem toolset VC++).
    const NATIVE_PKGS = [
      'canvas',
      'node-gyp',
      'sharp',
      'sqlite3',
      'better-sqlite3',
      'bcrypt',
      'node-sass',
      'fsevents',
      'deasync',
      'dbus-native',
      'libxmljs',
      'pkcs11js',
      'ursa',
      'webpack',
    ]
    // O npm visita TODAS essas chaves no install — nenhuma pode ter nativo.
    const sections = [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
      'peerDependenciesMeta',
    ] as const
    for (const section of sections) {
      const deps = (pkg as Record<string, Record<string, string | object>>)[section] || {}
      for (const [name, spec] of Object.entries(deps)) {
        for (const native of NATIVE_PKGS) {
          expect([section, name, spec]).not.toHaveProperty('fail')
          if (name === native) {
            throw new Error(
              `dependência NATIVA "${name}" em ${section} — o npm install passaria a exigir Visual Studio`,
            )
          }
          // "canvas" escondido dentro de uma especificação de versão (ex.:
          // "wa-sticker-formatter@npm:.../canvas") também é recusado.
          if (typeof spec === 'string' && spec.includes(native)) {
            throw new Error(`especificação de ${section} menciona "${native}": ${spec}`)
          }
        }
      }
    }
    // Causa raiz exata deste bug: qrcode 0.2.x dependia LITERALMENTE de
    // "canvas >= 0.4.3 <=1.0.4" — a versão embutida tem de ser 1.x (JS puro).
    const qrcodeSpec = pkg.dependencies['qrcode']
    expect(typeof qrcodeSpec).toBe('string')
    expect(qrcodeSpec).toMatch(/^\^1\./)
    // E nenhum NATIVO é o próprio "qrcode" — só para deixar a intenção clara.
    expect(NATIVE_PKGS).not.toContain('qrcode')
    // A lista de nativos do módulo é a mesma usada aqui (fonte única).
    expect(NATIVE_DEPENDENCY_BLOCKLIST).toContain('canvas')
  })

  it('assertNoNativeDependencies: canvas no package.json do conector quebra a GERAÇÃO do ZIP', () => {
    // O pacote tem de sair limpo.
    expect(() =>
      buildConnectorFiles('https://mhmixx.goskip.app/', 'chave-de-teste-0123456789abcdef'),
    ).not.toThrow()
    // O package.json gerado não contém "canvas" em NENHUMA posição.
    const pkgRaw = files.find((f) => f.name === 'package.json')!.content
    expect(pkgRaw.toLowerCase()).not.toContain('"canvas"')
    expect(pkgRaw.toLowerCase()).not.toContain('node-gyp')
    expect(pkgRaw.toLowerCase()).not.toContain('"sharp"')
    expect(pkgRaw.toLowerCase()).not.toContain('"sqlite3"')
    // A guarda exportada REPROVA cada nativo da lista, na seção que o npm visita.
    for (const native of NATIVE_DEPENDENCY_BLOCKLIST) {
      expect(() => assertNoNativeDependencies({ dependencies: { [native]: '^1.0.0' } })).toThrow(
        /nativa proibida|nativo/i,
      )
      expect(() =>
        assertNoNativeDependencies({ optionalDependencies: { [native]: '^1.0.0' } }),
      ).toThrow(/nativa proibida|nativo/i)
    }
    // Deps puras passam normalmente (o pacote atual não explode).
    expect(() =>
      assertNoNativeDependencies({
        dependencies: { 'whatsapp-web.js': '^1.26.0', qrcode: '^1.5.4' },
      }),
    ).not.toThrow()
    // E um package.json VAZIO também não.
    expect(() => assertNoNativeDependencies({})).not.toThrow()
  })

  it('v0.0.7: as dependências diretas do conector são exatamente whatsapp-web.js e qrcode (JS puro)', () => {
    const pkg = JSON.parse(files.find((f) => f.name === 'package.json')!.content)
    const allDeps = Object.keys(pkg.dependencies || {})
    // Allowlist explícita: nada além destes dois pode entrar (qualquer nova
    // dependência precisa ser auditada quanto a módulos nativos primeiro).
    expect(allDeps.sort()).toEqual(['qrcode', 'whatsapp-web.js'])
    // A árvore transitiva de qrcode@1.x é JS puro (pngjs etc.); a de
    // whatsapp-web.js não traz canvas sem o wa-sticker-formatter opcional.
    expect(pkg.dependencies['qrcode']).toMatch(/^\^1\./)
  })

  it('Instalar.bat v0.0.7: avisa quando o conector está em execução antes do npm install', () => {
    const lines = batLines('Instalar.bat', files.find((f) => f.name === 'Instalar.bat')!.content)
    // Detecção pelo título da janela (o Iniciar.bat cria com este título).
    expect(lines.some((l) => l.includes('WINDOWTITLE eq MHMIXX'))).toBe(true)
    // Ordem: checagem de Node → aviso de conector em execução → npm install.
    const idxCheck = lines.indexOf(':check_running')
    const idxNpm = lines.findIndex((l) => l.includes('call npm install'))
    expect(idxCheck).toBeGreaterThan(-1)
    expect(idxCheck).toBeLessThan(idxNpm)
    // Sem conector rodando, segue direto para instalar (não bloqueia).
    expect(lines).toContain('if errorlevel 1 goto install_deps')
    // Mensagem de aviso diz o que fazer (fechar janela / Parar.bat).
    expect(lines.some((l) => l.includes('Parar.bat'))).toBe(true)
    // Nenhum parêntese no trecho novo (fluxo goto/rótulos).
    for (const l of lines.slice(idxCheck, idxNpm)) {
      const t = l.trim()
      if (t !== '') {
        expect(/\(\s*$/.test(t)).toBe(false)
        expect(/^\s*\)/.test(t)).toBe(false)
      }
    }
  })

  it('Iniciar.bat v0.0.9: encerra conector antigo em execução antes de subir o node novo', () => {
    const lines = batLines('Iniciar.bat', files.find((f) => f.name === 'Iniciar.bat')!.content)
    // Rotina PowerShell: mata todo node.exe cujo comando contenha o caminho do
    // conector terminando em index.js (ou "index.js" — cobre o caso em que a
    // linha de comando do fantasma não traz o caminho completo).
    expect(lines.some((l) => l.includes('set "KILL_TARGET=%~dp0index.js"'))).toBe(true)
    const kill = lines.find(
      (l) => l.includes('powershell') && l.includes('Get-CimInstance Win32_Process'),
    )
    expect(kill).toBeTruthy()
    expect(kill!).toContain("name = 'node.exe'")
    expect(kill!).toContain('Stop-Process')
    expect(kill!).toContain("Contains('index.js')")
    // Fluxo goto/rótulos e mensagem pedida pelo usuário quando há processo antigo.
    expect(lines).toContain('if errorlevel 1 goto killed_old')
    expect(lines).toContain(':killed_old')
    expect(lines.some((l) => l.includes('Encerrando conector antigo em execucao...'))).toBe(true)
    // PID do lock (%TEMP%\mhmixx-connector.lock) também é finalizado — fonte
    // confiável mesmo quando a linha de comando não traz o caminho completo.
    expect(lines.some((l) => l.includes('mhmixx-connector.lock'))).toBe(true)
    expect(lines).toContain(':kill_old_lock')
    expect(lines).toContain(':kill_old_done')
    // O encerramento acontece ANTES de "node index.js" — nunca depois.
    const idxKill = lines.indexOf('set "KILL_TARGET=%~dp0index.js"')
    const idxRun = lines.findIndex((l) => l.includes('node index.js'))
    expect(idxKill).toBeGreaterThan(-1)
    expect(idxKill).toBeLessThan(idxRun)
    // Nenhum parêntese no trecho novo (fluxo goto/rótulos).
    for (const l of lines.slice(idxKill, idxRun)) {
      const t = l.trim()
      if (t !== '') {
        expect(/\(\s*$/.test(t)).toBe(false)
        expect(/^\s*\)/.test(t)).toBe(false)
        if (/^@?echo\b/i.test(t)) expect(/[()]/.test(t)).toBe(false)
      }
    }
  })

  it('Parar.bat v0.0.9: encerra TODOS os processos node do conector, inclusive sem janela', () => {
    const lines = batLines('Parar.bat', files.find((f) => f.name === 'Parar.bat')!.content)
    // Mesma rotina PowerShell do Iniciar.bat (linha de comando, não só janela).
    expect(lines.some((l) => l.includes('set "KILL_TARGET=%~dp0index.js"'))).toBe(true)
    const kill = lines.find(
      (l) => l.includes('powershell') && l.includes('Get-CimInstance Win32_Process'),
    )
    expect(kill).toBeTruthy()
    expect(kill!).toContain('Stop-Process')
    // PID do lock também é morto (processo em segundo plano sem janela).
    expect(lines.some((l) => l.includes('mhmixx-connector.lock'))).toBe(true)
    expect(lines).toContain(':stop_lock_done')
    // Filtro por janela fica por último (redundância), nunca é o único método.
    const idxKill = lines.indexOf('set "KILL_TARGET=%~dp0index.js"')
    const idxTitle = lines.findIndex((l) => l.includes('WINDOWTITLE eq MHMIXX'))
    expect(idxKill).toBeGreaterThan(-1)
    expect(idxTitle).toBeGreaterThan(idxKill)
    // Fluxo goto/rótulos: sem parêntese em echo nem bloco no trecho novo.
    for (const l of lines.slice(0, idxTitle)) {
      const t = l.trim()
      if (t !== '') {
        expect(/\(\s*$/.test(t)).toBe(false)
        expect(/^\s*\)/.test(t)).toBe(false)
        if (/^@?echo\b/i.test(t)) expect(/[()]/.test(t)).toBe(false)
      }
    }
  })

  it('Configurar-Inicio-Automatico.bat: cria atalho na pasta Inicializar', () => {
    const lines = batLines(
      'Configurar-Inicio-Automatico.bat',
      files.find((f) => f.name === 'Configurar-Inicio-Automatico.bat')!.content,
    )
    expect(lines.some((l) => l.includes('Programs\\Startup\\MHMIXX Conector.lnk'))).toBe(true)
    expect(lines.some((l) => l.includes('CreateShortcut'))).toBe(true)
  })
})

describe('blindagem da chave de integração — config.json nunca sai com o hash do banco', () => {
  it('isStoredHash reconhece hash SHA-256 (64 hex minúsculos) e rejeita chave pura', () => {
    expect(isStoredHash('a'.repeat(64))).toBe(true)
    expect(isStoredHash('0123456789abcdef'.repeat(4))).toBe(true)
    // O hash guardado é sempre minúsculo — maiúsculas só existem em chave pura.
    expect(isStoredHash('A'.repeat(64))).toBe(false)
    expect(isStoredHash('chave-de-teste-0123456789abcdef')).toBe(false)
    expect(isStoredHash('')).toBe(false)
    // 63 ou 65 hex não é hash SHA-256.
    expect(isStoredHash('a'.repeat(63))).toBe(false)
    expect(isStoredHash('a'.repeat(65))).toBe(false)
  })

  it('buildConnectorFiles RECUSA embutir um valor que é o hash do banco (401 garantido)', () => {
    const hash = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'
    expect(() => buildConnectorFiles('https://mhmixx.goskip.app', hash)).toThrow(
      /hash SHA-256.*chave pura/i,
    )
    // Chave pura de 64 caracteres alfanuméricos passa normalmente.
    expect(() =>
      buildConnectorFiles(
        'https://mhmixx.goskip.app',
        'Kx7pQ2mRz9vLb3nTjW5yHdF8sAc1eGu4Io6PqXzNb0Vm2CrEwSaDfGhJkLuYtBvX',
      ),
    ).not.toThrow()
    // isStoredHash NÃO marca uma chave pura alfanumérica de 64 como hash.
    expect(isStoredHash('Kx7pQ2mRz9vLb3nTjW5yHdF8sAc1eGu4Io6PqXzNb0Vm2CrEwSaDfGhJkLuYtBvX')).toBe(
      false,
    )
  })

  it('pacote sem chave NÃO sai com config.json (nunca sobra valor do banco para embutir)', () => {
    const files = buildConnectorFiles('https://mhmixx.goskip.app')
    expect(files.find((f) => f.name === 'config.json')).toBeUndefined()
  })
})
