import { FormEvent, useState } from 'react';
import { MessageCircle, Send, Sparkles, X } from 'lucide-react';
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

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    let answer = 'Gracias por escribirme 💌 Puedo orientarte sobre servicios, horarios, promos y gift cards. Si necesitas ayuda personal, escríbenos por WhatsApp o Instagram.';
    if (/prom|regalo|descuento/i.test(text)) {
      answer = 'La promo “Regala una cita de uñas” da 15% de descuento en los sets Intermedio y Exclusivo. Aplica cuando un hombre reserva la cita como regalo.';
    } else if (/domicilio|ubic|direc|zona|cochabamba/i.test(text)) {
      answer = 'Atendemos a domicilio en Cercado, Cochabamba. Al solicitar tu cita, indícanos la dirección y una referencia.';
    } else if (/horario|día|disponib|turno|cita|reserv/i.test(text)) {
      answer = 'Las citas son de lunes a viernes a las 7:00 a. m., con un turno por día. Se requiere un adelanto de Bs 30 para confirmar; escríbenos por WhatsApp para coordinarlo.';
    } else if (/coin|moned|fidelidad|valkyrian/i.test(text)) {
      answer = 'Cada servicio realizado suma 10 ValkyrianCoins, equivalentes a Bs 10 para canjear como descuento al pagar tu servicio.';
    } else if (/gift|tarjeta|cup[oó]n/i.test(text)) {
      answer = 'Las gift cards están disponibles por Bs 100, Bs 200 y Bs 300, y tienen una vigencia de 3 meses. Escríbenos por WhatsApp para coordinar la compra.';
    } else if (/precio|cu[aá]nt[oa] cuesta|costo|set|bs/i.test(text)) {
      answer = 'Los sets van de Bs 100 a Bs 300, según el nivel de detalle. En la sección de sets puedes comparar cada opción.';
    } else if (/servicio|acril|baño|bano/i.test(text)) {
      answer = 'El acrílico esculpido crea largo y forma; el baño de acrílico refuerza tu uña natural. Ambos incluyen preparación, estructura, color/diseño y sellado.';
    }
    setMessages((current) => [...current, { from: 'visitor', text }, { from: 'assistant', text: answer }]);
    setDraft('');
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
          <input aria-label="Escribe tu mensaje" placeholder="Escribe tu mensaje..." value={draft} onChange={(event) => setDraft(event.target.value)} />
          <button aria-label="Enviar mensaje" type="submit"><Send size={17} /></button>
        </form>
        <small className="chat-note">Asistente demostrativo · no conectado a IA ni a mensajes externos</small>
      </aside>}
      <button className={`assistant-launcher ${open ? 'is-open' : ''}`} onClick={() => setOpen((value) => !value)} aria-label={open ? 'Cerrar asistente' : 'Abrir asistente'}>
        {open ? <X size={20} /> : <MessageCircle size={20} />}
        {!open && <span>¿Te ayudo?</span>}
      </button>
    </>
  );
}
