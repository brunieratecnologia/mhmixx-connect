// SHA-256 no navegador (WebCrypto) — usado para comparar a chave pura salva no
// localStorage com o hash ativo do backend, SEM nunca enviar a chave pura para
// lugar nenhum. O hash devolvido pela tela é o mesmo algoritmo que o backend
// usa ($security.sha256) — hex minúsculo.
export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
