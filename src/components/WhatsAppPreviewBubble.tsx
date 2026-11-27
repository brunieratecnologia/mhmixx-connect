import React from 'react'
import { CheckCheck } from 'lucide-react'

interface WhatsAppPreviewBubbleProps {
  title?: string
  content: string
  time?: string
  priority?: string
}

export const WhatsAppPreviewBubble: React.FC<WhatsAppPreviewBubbleProps> = ({
  title,
  content,
  time = '10:30',
  priority,
}) => {
  return (
    <div className="bg-[#EFEAE2] p-4 rounded-xl border border-[#BDA3D2]/40 max-w-sm w-full shadow-inner select-none relative overflow-hidden">
      {/* Top Bar do balão / Marca MHMIXX */}
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#BDA3D2]/30 text-[10px] text-[#302338]/60 font-semibold">
        <span className="flex items-center gap-1 text-[#45205F]">
          <span className="size-2 rounded-full bg-[#16A34A]" />
          MHMIXX CONNECT • WhatsApp
        </span>
        {priority && (
          <span className="bg-[#783FA1]/20 text-[#45205F] px-1.5 py-0.2 rounded font-bold">
            {priority}
          </span>
        )}
      </div>

      {/* Balão de Mensagem */}
      <div className="bg-[#FFFFFF] rounded-2xl rounded-tr-none p-3.5 shadow-sm text-xs text-[#302338] space-y-2 border border-black/5 relative">
        {title && (
          <div className="font-bold text-xs text-[#45205F] border-b border-black/5 pb-1">
            {title}
          </div>
        )}

        <div className="whitespace-pre-wrap leading-relaxed break-words font-sans text-[12px]">
          {content || 'Digite o conteúdo da mensagem...'}
        </div>

        {/* Rodapé do balão com horário e dupla marcação azul */}
        <div className="flex items-center justify-end gap-1 pt-1 text-[10px] text-[#302338]/60">
          <span>{time}</span>
          <CheckCheck className="size-3.5 text-[#3B82F6]" aria-label="Lida pelo destinatário" />
        </div>
      </div>
    </div>
  )
}
