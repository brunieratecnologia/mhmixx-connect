// Gerador de ZIP (sem streaming, ZIP clássico PKZip) — implementação própria,
// sem dependências externas. Gera entradas STORE (sem compressão) com CRC32.
// CRC32 (IEEE 802.3, poly 0xEDB88320)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[i] = c >>> 0
  }
  return table
})()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

interface ZipEntry {
  name: string
  data: Uint8Array
}

function dosDateTime(d: Date): { time: number; date: number } {
  const time =
    ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() / 2) & 0x1f)
  const date =
    (((d.getFullYear() - 1980) & 0x7f) << 9) |
    (((d.getMonth() + 1) & 0xf) << 5) |
    (d.getDate() & 0x1f)
  return { time, date }
}

/**
 * Cria um arquivo ZIP a partir de uma lista de arquivos (nome com caminho relativo).
 * Suporta pastas implicitamente (usando "/" no nome). Retorno: Blob para download.
 */
export function createZip(files: { name: string; content: string }[]): Blob {
  const encoder = new TextEncoder()
  const entries: ZipEntry[] = files.map((f) => ({ name: f.name, data: encoder.encode(f.content) }))
  const { time, date } = dosDateTime(new Date())

  const chunks: Uint8Array[] = []
  const centralRecords: Uint8Array[] = []
  let offset = 0

  const u16 = (v: number) => new Uint8Array([v & 0xff, (v >>> 8) & 0xff])
  const u32 = (v: number) =>
    new Uint8Array([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff])

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const crc = crc32(entry.data)

    const local = new Uint8Array(30 + nameBytes.length)
    local.set(u32(0x04034b50), 0)
    local.set(u16(20), 4) // version needed
    local.set(u16(0x0800), 6) // flags: UTF-8
    local.set(u16(0), 8) // method: STORE
    local.set(u16(time), 10)
    local.set(u16(date), 12)
    local.set(u32(crc), 14)
    local.set(u32(entry.data.length), 18)
    local.set(u32(entry.data.length), 22)
    local.set(u16(nameBytes.length), 26)
    local.set(u16(0), 28)
    local.set(nameBytes, 30)

    chunks.push(local, entry.data)

    const central = new Uint8Array(46 + nameBytes.length)
    central.set(u32(0x02014b50), 0)
    central.set(u16(20), 4) // version made by
    central.set(u16(20), 6) // version needed
    central.set(u16(0x0800), 8)
    central.set(u16(0), 10)
    central.set(u16(time), 12)
    central.set(u16(date), 14)
    central.set(u32(crc), 16)
    central.set(u32(entry.data.length), 20)
    central.set(u32(entry.data.length), 24)
    central.set(u16(nameBytes.length), 28)
    central.set(u16(0), 30) // extra
    central.set(u16(0), 32) // comment
    central.set(u16(0), 34) // disk
    central.set(u16(0), 36) // internal attrs
    central.set(u32(0), 38) // external attrs
    central.set(u32(offset), 42)
    central.set(nameBytes, 46)
    centralRecords.push(central)

    offset += local.length + entry.data.length
  }

  const centralSize = centralRecords.reduce((s, c) => s + c.length, 0)
  const end = new Uint8Array(22)
  end.set(u32(0x06054b50), 0)
  end.set(u16(0), 4)
  end.set(u16(0), 6)
  end.set(u16(entries.length), 8)
  end.set(u16(entries.length), 10)
  end.set(u32(centralSize), 12)
  end.set(u32(offset), 16)
  end.set(u16(0), 20)

  const all = [...chunks, ...centralRecords, end]
  const total = all.reduce((s, c) => s + c.length, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const c of all) {
    out.set(c, pos)
    pos += c.length
  }
  return new Blob([out], { type: 'application/zip' })
}

/** Dispara o download do Blob como arquivo no navegador. */
export function downloadZip(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
