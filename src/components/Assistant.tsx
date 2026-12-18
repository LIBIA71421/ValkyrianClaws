import { FormEvent, useEffect, useRef, useState } from 'react';
import { MessageCircle, Mic, Send, Sparkles, X } from 'lucide-react';
import { api, jsonBody } from '../data/api';
import { instagramUrl, whatsappUrl } from '../data/contact';

interface SpeechRecognitionResultLike extends ArrayLike<{ transcript: string }> {}

interface SpeechRecognitionResultEvent extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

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
  const [isListening, setIsListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => () => {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.stop();
    }
  }, []);

  async function sendMessage(text: string) {
    const message = text.trim();
    if (!message || isSending) return;
    if (recognitionRef.current) {
      recognitionRef.current.onresult = null;
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setIsListening(false);
    }
    setMessages((current) => [...current, { from: 'visitor', text: message }]);
    setDraft('');
    setVoiceMessage('');
    setIsSending(true);
    try {
      const { answer } = await api<{ answer: string }>('/assistant', {
        method: 'POST',
        body: jsonBody({ message }),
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

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendMessage(draft);
  }

  function toggleVoiceInput() {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }
    const speechWindow = window as SpeechRecognitionWindow;
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceMessage('El dictado por voz no está disponible en este navegador. Puedes escribir tu consulta.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'es-BO';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const spokenText = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .join(' ')
        .trim();
      if (spokenText) setDraft((current) => current ? `${current} ${spokenText}` : spokenText);
      setVoiceMessage('');
    };
    recognition.onerror = () => setVoiceMessage('No se pudo acceder al micrófono. Revisa el permiso o escribe tu consulta.');
    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
        setIsListening(false);
      }
    };
    recognitionRef.current = recognition;
    setIsListening(true);
    setVoiceMessage('Te escucho…');
    try {
      recognition.start();
    } catch (error) {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceMessage('No se pudo iniciar el dictado. Puedes escribir tu consulta.');
      console.error(error);
    }
  }

  function suggestionsVisible() {
    return messages.length === 1 && !isSending;
  }

  function closeAssistant() {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setIsListening(false);
    }
    setOpen(false);
  }

  return (
    <>
      {open && <aside className="chat-panel" aria-label="Asistente Valkyria">
        <header className="chat-header">
          <div className="chat-avatar"><Sparkles size={16} /></div>
          <div><strong>Valkyria</strong><span>asistente del estudio</span></div>
          <button className="icon-button" onClick={closeAssistant} aria-label="Cerrar asistente"><X size={18} /></button>
        </header>
        <div className="chat-messages" aria-live="polite" aria-busy={isSending}>
          {messages.map((message, index) => <p className={`chat-message ${message.from}`} key={index}>{message.text}</p>)}
          {suggestionsVisible() && <div className="chat-suggestions" aria-label="Consultas frecuentes">
            <button className="chat-suggestion" type="button" onClick={() => void sendMessage('¿Qué servicios y precios tienen?')}>Servicios y precios</button>
            <button className="chat-suggestion" type="button" onClick={() => void sendMessage('¿Qué horarios y días hay para agendar?')}>Horarios</button>
            <button className="chat-suggestion" type="button" onClick={() => void sendMessage('¿Qué gift cards ofrecen?')}>Gift cards</button>
          </div>}
          <button className="chat-book" onClick={onBook}>Ver agenda <span>↗</span></button>
          <div className="chat-social-links"><a href={whatsappUrl} target="_blank" rel="noreferrer">WhatsApp ↗</a><a href={instagramUrl} target="_blank" rel="noreferrer">Instagram ↗</a></div>
        </div>
        <form className="chat-compose" onSubmit={send}>
          <input aria-label="Escribe tu mensaje" placeholder={isSending ? 'Valkyria está respondiendo…' : 'Escribe tu mensaje...'} value={draft} onChange={(event) => setDraft(event.target.value)} disabled={isSending} />
          <button className="chat-voice-button" type="button" onClick={toggleVoiceInput} aria-label={isListening ? 'Detener dictado por voz' : 'Dictar mensaje por voz'} aria-pressed={isListening} disabled={isSending}>
            <Mic size={17} />
          </button>
          <button aria-label="Enviar mensaje" type="submit" disabled={isSending || !draft.trim()}><Send size={17} /></button>
        </form>
        {voiceMessage && <span className="chat-voice-status" role="status">{voiceMessage}</span>}
        <small className="chat-note">Asistente virtual del estudio · las citas se confirman desde Agenda</small>
      </aside>}
      <button className={`assistant-launcher ${open ? 'is-open' : ''}`} onClick={() => open ? closeAssistant() : setOpen(true)} aria-label={open ? 'Cerrar asistente' : 'Abrir asistente'}>
        {open ? <X size={20} /> : <MessageCircle size={20} />}
        {!open && <span>¿Te ayudo?</span>}
      </button>
    </>
  );
}
