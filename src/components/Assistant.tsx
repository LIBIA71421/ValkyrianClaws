import { FormEvent, useState } from 'react';
import { MessageCircle, Send, Sparkles, X } from 'lucide-react';
import { api, jsonBody } from '../data/api';
import { instagramUrl, whatsappUrl } from '../data/contact';

interface AssistantProps {
  onBook: () => void;
}

interface Message {
  from: 'assistant' | 'visitor';
  text: string;
}

export default function Assistant({ onBook }: AssistantProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { from: 'assistant', text: 'Hola, soy Valkyria ✨ ¿Te ayudo a elegir un servicio o encontrar tu próxima cita?' },
  ]);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || isSending) return;
    setMessages((current) => [...current, { from: 'visitor', text }]);
    setDraft('');
    setIsSending(true);
    try {
      const { answer } = await api<{ answer: string }>('/assistant', {
        method: 'POST',
        body: jsonBody({ message: text }),
      });
      setMessages((current) => [...current, { from: 'assistant', text: answer }]);
    } catch (error) {
      setMessages((current) => [...current, {
        from: 'assistant',
        text: error instanceof Error ? error.message : 'El asistente está temporalmente ocupado. Puedes escribirnos por WhatsApp o Instagram.',
      }]);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <>
      {open && <aside className="chat-panel" aria-label="Asistente Valkyria">
        <header className="chat-header">
          <div className="chat-avatar"><Sparkles size={16} /></div>
          <div><strong>Valkyria</strong><span>asistente del estudio</span></div>
          <button className="icon-button" onClick={() => setOpen(false)} aria-label="Cerrar asistente"><X size={18} /></button>
        </header>
        <div className="chat-messages" aria-live="polite">
          {messages.map((message, index) => <p className={`chat-message ${message.from}`} key={index}>{message.text}</p>)}
          <button className="chat-book" onClick={onBook}>Ver agenda <span>↗</span></button>
          <div className="chat-social-links"><a href={whatsappUrl} target="_blank" rel="noreferrer">WhatsApp ↗</a><a href={instagramUrl} target="_blank" rel="noreferrer">Instagram ↗</a></div>
        </div>
        <form className="chat-compose" onSubmit={send}>
          <input aria-label="Escribe tu mensaje" placeholder={isSending ? 'Valkyria está respondiendo…' : 'Escribe tu mensaje...'} value={draft} onChange={(event) => setDraft(event.target.value)} disabled={isSending} />
          <button aria-label="Enviar mensaje" type="submit" disabled={isSending || !draft.trim()}><Send size={17} /></button>
        </form>
        <small className="chat-note">Asistente virtual del estudio · las citas se confirman desde Agenda</small>
      </aside>}
      <button className={`assistant-launcher ${open ? 'is-open' : ''}`} onClick={() => setOpen((value) => !value)} aria-label={open ? 'Cerrar asistente' : 'Abrir asistente'}>
        {open ? <X size={20} /> : <MessageCircle size={20} />}
        {!open && <span>¿Te ayudo?</span>}
      </button>
    </>
  );
}
