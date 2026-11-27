/**
 * Helpers para normalização e máscara de telefone no Brasil / E.164
 */

// Normaliza qualquer entrada de telefone para o padrão E.164 (+55DDDXXXXXXXXX)
export function normalizePhoneToE164(input: string): string {
  if (!input) return ''
  // Apenas dígitos
  let digits = input.replace(/\D/g, '')

  // Se já tiver 55 no início e tiver 12 ou 13 dígitos
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return `+${digits}`
  }

  // Se o usuário digitou sem 55 (10 ou 11 dígitos): ex 11987654321 ou 1238921122
  if (digits.length === 10 || digits.length === 11) {
    return `+55${digits}`
  }

  // Caso seja internacional ou já com DDI qualquer
  if (input.startsWith('+')) {
    return `+${digits}`
  }

  return `+${digits}`
}

// Máscara amigável para exibição: +55 (12) 98765-4321 ou (12) 98765-4321
export function formatPhoneDisplay(phone: string): string {
  if (!phone) return ''
  const digits = phone.replace(/\D/g, '')

  if (digits.startsWith('55') && digits.length >= 12) {
    const ddd = digits.slice(2, 4)
    const rest = digits.slice(4)
    if (rest.length === 9) {
      return `+55 (${ddd}) ${rest.slice(0, 5)}-${rest.slice(5)}`
    } else if (rest.length === 8) {
      return `+55 (${ddd}) ${rest.slice(0, 4)}-${rest.slice(4)}`
    }
  }

  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  }

  return phone
}
