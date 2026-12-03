// Private chat between the customer and the one driver who accepted their ride.
// Nobody else sees it. In mock mode messages stay local; with the backend they
// go through /api/rides/:id/chat.
import { useState } from 'react'
import type { ChatMessage } from '../data'

export default function ChatBox({ peerName, initial, onClose }: { peerName: string; initial: ChatMessage[]; onClose?: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>(initial)
  const [text, setText] = useState('')

  const send = () => {
    const t = text.trim()
    if (!t) return
    setMessages((m) => [...m, { id: `m${Date.now()}`, from: 'me', text: t, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }])
    setText('')
    // Canned driver reply in demo mode so the chat feels alive.
    setTimeout(() => {
      setMessages((m) => [...m, { id: `r${Date.now()}`, from: 'them', text: 'On my way — I’ll be there in a couple of minutes.', time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }])
    }, 1200)
  }

  return (
    <div className="chat">
      <div className="chat-head">
        <span>💬 Chat with {peerName}</span>
        <span className="chat-private">Private — only you two can see this</span>
        {onClose && <button className="link-btn" onClick={onClose}>Close ✕</button>}
      </div>
      <div className="chat-body">
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.from === 'me' ? 'mine' : 'theirs'}`}>
            <span>{m.text}</span><small>{m.time}</small>
          </div>
        ))}
      </div>
      <div className="chat-input">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${peerName}…`} onKeyDown={(e) => e.key === 'Enter' && send()} />
        <button className="btn primary" onClick={send}>Send</button>
      </div>
    </div>
  )
}
