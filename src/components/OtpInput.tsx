// 6-digit email OTP input — Verify stays disabled until all 6 digits are entered.
import { useRef } from 'react'

export default function OtpInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([])

  const setDigit = (i: number, raw: string) => {
    const digit = raw.replace(/[^0-9]/g, '').slice(-1)
    const chars = value.padEnd(6, ' ').split('')
    chars[i] = digit || ' '
    const next = chars.join('').replace(/ /g, '').slice(0, 6)
    // Rebuild keeping positions: simpler — take current digits, replace index.
    const digits = value.split('')
    if (digit) digits[i] = digit
    else digits.splice(i, 1)
    onChange(digits.join('').slice(0, 6))
    if (digit && i < 5) refs.current[i + 1]?.focus()
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, 6)
    if (pasted) { e.preventDefault(); onChange(pasted); refs.current[Math.min(pasted.length, 5)]?.focus() }
  }

  return (
    <div className="otp-row" role="group" aria-label="6-digit code" onPaste={handlePaste}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el }}
          className="otp-box"
          inputMode="numeric"
          maxLength={1}
          value={value[i] ?? ''}
          onChange={(e) => setDigit(i, e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Backspace' && !value[i] && i > 0) refs.current[i - 1]?.focus() }}
          aria-label={`Digit ${i + 1}`}
        />
      ))}
    </div>
  )
}
