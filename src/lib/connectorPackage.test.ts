// Teste de QA: regras críticas dos .bat do pacote do conector v0.0.3.
// v0.0.3: Instalar.bat baixa o Chrome do Puppeteer (npx puppeteer browsers install
// chrome) — sem isso o conector falhava com "Could not find Chrome"; o index.js
// tem rede de segurança (ensureChrome) e diagnóstico claro de chave (401 x ausente).
// Espelha a validação do pacote, mas usando o runner de testes do projeto:
//  - NENHUM parêntese em linha de echo nem bloco multilinha if/for (a causa real
//    de ". foi inesperado neste momento." — parênteses em `for /f ... in ('cmd')`
//    e no PowerShell são sintaxe OBRIGATÓRIA e ficam);
//  - todo .bat termina com "exit /b" e tem pause — nunca fecha sem mostrar o motivo;
//  - cada .bat grava log com data/hora (rotina :log + LOGFILE);
//  - CRLF puro, ASCII, sem BOM, chcp 65001, where node, nodejs.org/pt-br.
import { describe, it, expect } from 'vitest'
// Vitest já está no projeto (usado pelos testes de QA do template).
import { buildConnectorFiles } from './connectorPackage'

const BAT_LOG = {
  'Instalar.bat': 'instalacao.log',
  'Iniciar.bat': 'conector.log',
  'Parar.bat': 'parar.log',
  'Configurar-Inicio-Automatico.bat': 'inicio-automatico.log',
}
const BAT_NAMES = Object.keys(BAT_LOG)

function batLines(name: string, content: string): string[] {
  return content.split('\r\n')
}

describe('pacote do conector — scripts .bat', () => {
  const files = buildConnectorFiles('https://mhmixx.goskip.app/', 'chave-de-teste-0123456789abcdef')

  it('gera exatamente 7 arquivos', () => {
    expect(files).toHaveLength(7)
    expect(files.map((f) => f.name).sort()).toEqual(
      [
        'Configurar-Inicio-Automatico.bat',
        'Instalar.bat',
        'Iniciar.bat',
        'LEIA-ME.txt',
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

  it.each(['Instalar.bat', 'Iniciar.bat'])(
    '%s: checa Node com where node + versao >= 18 e aponta nodejs.org/pt-br',
    (name) => {
      const lines = batLines(name, files.find((f) => f.name === name)!.content)
      expect(lines).toContain('where node >nul 2>nul')
      expect(lines).toContain(
        'for /f "tokens=1,2 delims=v." %%A in (\'node --version\') do set /a NODE_MAJOR=%%A*1000+%%B',
      )
      expect(lines.some((l) => l.includes('https://nodejs.org/pt-br'))).toBe(true)
    },
  )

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
    expect(index).toMatch(/APP_VERSION = '0\.0\.3'/)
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
