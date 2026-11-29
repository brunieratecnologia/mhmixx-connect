// Chave de integração pura do conector — persistência LOCAL no navegador.
//
// O backend guarda apenas o hash SHA-256 da chave de integração (por design, e
// não mudamos isso). A chave PURA existe só na resposta do POST /connector/key,
// no momento da geração. Antes ela vivia apenas em memória do React: quando a
// sessão caía e o usuário logava de novo, a chave pura se perdia e o download
// do pacote saía "(sem chave)" — o bug relatado.
//
// Agora a chave pura é gravada no localStorage DO NAVEGADOR na máquina do
// administrador no momento da geração. Relogar (na mesma máquina e navegador)
// não perde mais a chave: a tela Integrações recarrega-a do localStorage e o
// ZIP volta a sair com config.json. Se a chave local divergir do hash ativo do
// backend (chave revogada/trocada em outro lugar), a tela mostra aviso e oferece
// "Gerar nova chave".
//
// A guarda existente é mantida: buildConnectorFiles continua RECUSANDO embutir
// um valor que seja hash SHA-256, e um pacote sem chave continua saindo sem
// config.json.

const STORAGE_KEY = 'mhmixx.connector.integration_key'

/** Lê a chave pura salva neste navegador (ou null). Nunca lança. */
export function loadStoredKey(): string | null {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY)
    return v && v.trim() ? v.trim() : null
  } catch {
    return null
  }
}

/** Grava a chave pura neste navegador. Chave vazia limpa o registro. */
export function saveStoredKey(key: string): void {
  try {
    const trimmed = key.trim()
    if (trimmed) window.localStorage.setItem(STORAGE_KEY, trimmed)
    else window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // localStorage indisponível (navegação privada/restrições): o comportamento
    // cai para o anterior — chave só em memória da sessão.
  }
}

/** Remove a chave salva (ex.: ao revogar a chave no backend). */
export function clearStoredKey(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // sem localStorage — nada a limpar
  }
}
