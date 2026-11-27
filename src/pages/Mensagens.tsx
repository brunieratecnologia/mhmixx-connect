import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { logAudit } from '@/lib/audit'
import { WhatsAppPreviewBubble } from '@/components/WhatsAppPreviewBubble'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  MessageSquareText,
  Plus,
  Eye,
  Copy,
  Edit2,
  Trash2,
  CheckCircle2,
  PowerOff,
  AlertCircle,
  Loader2,
  FileText,
  Sparkles,
  Paperclip,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'

interface MessageRecord {
  id: string
  title: string
  category: string
  content: string
  priority: 'Baixa' | 'Média' | 'Alta' | 'Crítica'
  active?: boolean
  user_responsible?: string
  attachment_type?: string
  created: string
  expand?: {
    user_responsible?: { name: string; email: string }
  }
}

export default function Mensagens() {
  const { profile, user } = useAuth()

  const [messages, setMessages] = useState<MessageRecord[]>([])
  const [loading, setLoading] = useState(true)

  // Modais
  const [previewMsg, setPreviewMsg] = useState<MessageRecord | null>(null)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [editingMsg, setEditingMsg] = useState<MessageRecord | null>(null)

  // Formulário
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('Alertas')
  const [content, setContent] = useState('')
  const [priority, setPriority] = useState<'Baixa' | 'Média' | 'Alta' | 'Crítica'>('Média')
  const [active, setActive] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canEdit = profile !== 'visualizador'

  const fetchMessages = async () => {
    setLoading(true)
    try {
      const records = await pb.collection('messages').getFullList<MessageRecord>({
        sort: '-created',
        expand: 'user_responsible',
      })
      setMessages(records)
    } catch (e) {
      console.error('Erro ao carregar mensagens:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchMessages()
  }, [])

  const openNew = () => {
    setEditingMsg(null)
    setTitle('')
    setCategory('Alertas')
    setContent('')
    setPriority('Média')
    setActive(true)
    setError(null)
    setEditDialogOpen(true)
  }

  const openEdit = (m: MessageRecord) => {
    setEditingMsg(m)
    setTitle(m.title)
    setCategory(m.category)
    setContent(m.content)
    setPriority(m.priority)
    setActive(m.active ?? true)
    setError(null)
    setEditDialogOpen(true)
  }

  const handleDuplicate = async (m: MessageRecord) => {
    if (!canEdit) return
    try {
      const newPayload = {
        title: `${m.title} (Cópia)`,
        category: m.category,
        content: m.content,
        priority: m.priority,
        active: true,
        user_responsible: user?.id || null,
        attachment_type: m.attachment_type || '',
      }
      const created = await pb.collection('messages').create(newPayload)
      await logAudit('duplicate', 'messages', created.id, newPayload)
      await fetchMessages()
    } catch (err: unknown) {
      alert('Erro ao duplicar mensagem: ' + (err instanceof Error ? err.message : String(err)))
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !content.trim()) {
      setError('Título e Conteúdo da mensagem são obrigatórios.')
      return
    }

    setSaving(true)
    setError(null)

    try {
      const payload = {
        title: title.trim(),
        category: category.trim(),
        content: content.trim(),
        priority,
        active,
        user_responsible: user?.id || null,
      }

      if (editingMsg) {
        await pb.collection('messages').update(editingMsg.id, payload)
        await logAudit('update', 'messages', editingMsg.id, payload)
      } else {
        const created = await pb.collection('messages').create(payload)
        await logAudit('create', 'messages', created.id, payload)
      }

      await fetchMessages()
      setEditDialogOpen(false)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar mensagem.')
    } finally {
      setSaving(false)
    }
  }

  // Exclusão Lógica: active = false para preservar histórico de envios
  const handleLogicalDelete = async (m: MessageRecord) => {
    if (!canEdit) return
    if (
      !confirm(
        `Deseja desativar/excluir a mensagem "${m.title}" da biblioteca ativa? O histórico de envios anteriores será preservado.`,
      )
    )
      return

    try {
      await pb.collection('messages').update(m.id, { active: false })
      await logAudit('deactivate', 'messages', m.id, { active: false })
      await fetchMessages()
    } catch (err: unknown) {
      alert('Erro ao desativar: ' + (err instanceof Error ? err.message : String(err)))
    }
  }

  const priorityColor = (p: string) => {
    switch (p) {
      case 'Crítica':
        return 'bg-red-100 text-red-800 border-red-200'
      case 'Alta':
        return 'bg-amber-100 text-amber-800 border-amber-200'
      case 'Média':
        return 'bg-blue-100 text-blue-800 border-blue-200'
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200'
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#FFFDF8] p-5 rounded-2xl border border-[#BDA3D2]/30 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-[#302338] flex items-center gap-2">
            <MessageSquareText className="size-5 text-[#783FA1]" />
            Biblioteca de Mensagens
          </h2>
          <p className="text-xs text-[#302338]/70 mt-0.5">
            Modelos de comunicação institucional com pré-visualização estilo WhatsApp e snapshot na
            fila.
          </p>
        </div>

        {canEdit && (
          <Button
            onClick={openNew}
            className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] font-semibold text-xs flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Plus className="size-4" />
            Nova Mensagem
          </Button>
        )}
      </div>

      {/* Grid de Mensagens */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {loading ? (
          <div className="col-span-full p-12 text-center text-xs text-[#302338]/70 flex items-center justify-center gap-2">
            <Loader2 className="size-4 animate-spin text-[#783FA1]" />
            Carregando mensagens da biblioteca...
          </div>
        ) : messages.length === 0 ? (
          <div className="col-span-full p-12 text-center space-y-2 bg-[#FFFDF8] rounded-2xl border border-[#BDA3D2]/30">
            <p className="text-sm font-semibold text-[#302338]">Nenhuma mensagem cadastrada.</p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`p-5 rounded-2xl bg-[#FFFDF8] border transition-all duration-200 flex flex-col justify-between ${
                msg.active
                  ? 'border-[#BDA3D2]/40 shadow-sm'
                  : 'border-gray-200 bg-gray-50/70 opacity-75'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider bg-[#BDA3D2]/25 text-[#45205F] px-2.5 py-0.5 rounded-full">
                    {msg.category}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${priorityColor(
                      msg.priority,
                    )}`}
                  >
                    {msg.priority}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-[#45205F] leading-tight">{msg.title}</h3>
                  <p className="text-[11px] text-[#302338]/60 mt-1 line-clamp-3 whitespace-pre-wrap font-sans">
                    {msg.content}
                  </p>
                </div>

                <div className="text-[10px] text-[#302338]/50 pt-2 border-t border-[#BDA3D2]/20 flex justify-between items-center">
                  <span>Criada em: {new Date(msg.created).toLocaleDateString('pt-BR')}</span>
                  <span className={msg.active ? 'text-emerald-700 font-semibold' : 'text-gray-500'}>
                    {msg.active ? 'Ativa' : 'Desativada'}
                  </span>
                </div>
              </div>

              {/* Ações */}
              <div className="flex items-center justify-between gap-1 pt-4 mt-2 border-t border-[#BDA3D2]/20">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewMsg(msg)}
                  className="h-7 text-xs border-[#BDA3D2]/50 text-[#45205F] hover:bg-[#BDA3D2]/20 px-2"
                >
                  <Eye className="size-3 mr-1 text-[#783FA1]" />
                  WhatsApp
                </Button>

                <div className="flex items-center gap-1">
                  {canEdit && (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDuplicate(msg)}
                        className="h-7 px-2 text-xs text-[#302338]/70 hover:text-[#45205F]"
                        title="Duplicar modelo"
                        aria-label={`Duplicar mensagem ${msg.title}`}
                      >
                        <Copy className="size-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEdit(msg)}
                        className="h-7 px-2 text-xs text-[#783FA1] hover:text-[#45205F]"
                        title="Editar"
                        aria-label={`Editar mensagem ${msg.title}`}
                      >
                        <Edit2 className="size-3" />
                      </Button>
                      {msg.active && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleLogicalDelete(msg)}
                          className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
                          title="Desativar da biblioteca"
                          aria-label={`Desativar mensagem ${msg.title}`}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal Pré-visualização Estilo WhatsApp */}
      <Dialog open={!!previewMsg} onOpenChange={(open) => !open && setPreviewMsg(null)}>
        <DialogContent className="bg-[#F7F1E5] border-[#BDA3D2]/40 sm:max-w-md text-[#302338]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#45205F] flex items-center gap-2">
              <Eye className="size-4 text-[#783FA1]" />
              Pré-visualização WhatsApp
            </DialogTitle>
          </DialogHeader>

          {previewMsg && (
            <div className="flex justify-center py-2">
              <WhatsAppPreviewBubble
                title={previewMsg.title}
                content={previewMsg.content}
                priority={previewMsg.priority}
              />
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              size="sm"
              onClick={() => setPreviewMsg(null)}
              className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
            >
              Fechar Visualização
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Criar/Editar com Prévia em Tempo Real */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="bg-[#FFFDF8] border-[#BDA3D2]/40 max-w-4xl text-[#302338]">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#302338]">
              {editingMsg ? 'Editar Mensagem' : 'Cadastrar Mensagem na Biblioteca'}
            </DialogTitle>
          </DialogHeader>

          {error && (
            <div
              role="alert"
              className="p-3 text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-2"
            >
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            {/* Lado Esquerdo: Formulário */}
            <form id="msg-form" onSubmit={handleSave} className="space-y-3.5">
              <div className="space-y-1">
                <Label htmlFor="msg-title" className="text-xs font-semibold">
                  Título da Mensagem *
                </Label>
                <Input
                  id="msg-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: ALERTA – VERIFICAÇÃO DOS FREEZERS"
                  className="bg-white border-[#BDA3D2]/50 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="msg-category" className="text-xs font-semibold">
                    Categoria *
                  </Label>
                  <select
                    id="msg-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
                  >
                    <option value="Alertas">Alertas</option>
                    <option value="Informativos">Informativos</option>
                    <option value="Operacional">Operacional</option>
                    <option value="Urgências">Urgências</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="msg-priority" className="text-xs font-semibold">
                    Prioridade *
                  </Label>
                  <select
                    id="msg-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as any)}
                    className="w-full h-9 rounded-md border border-[#BDA3D2]/50 bg-white px-2 text-xs text-[#302338]"
                  >
                    <option value="Baixa">Baixa</option>
                    <option value="Média">Média</option>
                    <option value="Alta">Alta</option>
                    <option value="Crítica">Crítica</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between items-center">
                  <Label htmlFor="msg-content" className="text-xs font-semibold">
                    Conteúdo com Emojis (WhatsApp) *
                  </Label>
                  <span className="text-[10px] text-[#302338]/60">Suporta quebras de linha</span>
                </div>
                <Textarea
                  id="msg-content"
                  required
                  rows={8}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Digite aqui o texto do aviso, instruções e alertas..."
                  className="bg-white border-[#BDA3D2]/50 text-xs font-sans leading-relaxed"
                />
              </div>

              {/* Estrutura futura de anexos (PDFs/Imagens) */}
              <div className="p-2.5 bg-[#F7F1E5]/70 border border-dashed border-[#BDA3D2]/60 rounded-lg text-xs text-[#302338]/80 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Paperclip className="size-4 text-[#783FA1]" />
                  <div>
                    <span className="font-semibold block text-[11px]">
                      Anexos (Imagens, PDFs, Docs)
                    </span>
                    <span className="text-[10px] text-[#302338]/60">
                      Estrutura preparada para versões futuras.
                    </span>
                  </div>
                </div>
                <span className="text-[10px] bg-white px-2 py-0.5 rounded border border-[#BDA3D2]/40 text-[#45205F] font-semibold">
                  Em breve
                </span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  id="msg-active"
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="size-4 text-[#783FA1] rounded border-[#BDA3D2]"
                />
                <Label htmlFor="msg-active" className="text-xs cursor-pointer font-medium">
                  Mensagem ativa na biblioteca
                </Label>
              </div>
            </form>

            {/* Lado Direito: Pré-visualização Dinâmica */}
            <div className="flex flex-col items-center justify-center p-4 bg-[#F7F1E5] rounded-xl border border-[#BDA3D2]/30 space-y-2">
              <span className="text-xs font-semibold text-[#45205F] flex items-center gap-1.5 self-start">
                <Sparkles className="size-3.5 text-[#783FA1]" />
                Pré-visualização em tempo real
              </span>
              <WhatsAppPreviewBubble
                title={title || 'Título do Alerta'}
                content={
                  content ||
                  'Digite o conteúdo no formulário ao lado para visualizar a formatação no WhatsApp...'
                }
                priority={priority}
              />
            </div>
          </div>

          <DialogFooter className="pt-3 border-t border-[#BDA3D2]/20">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditDialogOpen(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="msg-form"
              size="sm"
              disabled={saving}
              className="bg-[#783FA1] hover:bg-[#45205F] text-[#FFFDF8] text-xs font-semibold"
            >
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  Salvando...
                </>
              ) : (
                'Salvar Mensagem'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
