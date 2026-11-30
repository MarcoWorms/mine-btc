import { HelpCircle, Lock, Trophy, X } from 'lucide-react'

interface WhyZerosModalProps {
  open: boolean
  onClose: () => void
  targetZeros: number
  jackpotUsd: number
}

const LADDER_EXAMPLES = [
  { zeros: 1, prefix: '0', tail: 'a9f3c8…', rarity: '1 in 16', color: '#22ff88' },
  { zeros: 4, prefix: '0000', tail: '7e2b1d…', rarity: '1 in 65K', color: '#00e5ff' },
  { zeros: 6, prefix: '000000', tail: '4c8a91…', rarity: '1 in 16.7M', color: '#ff2a85' },
  { zeros: 8, prefix: '00000000', tail: '91f20e…', rarity: '1 in 4.3B', color: '#ffb800' },
]

export function WhyZerosModal({ open, onClose, targetZeros, jackpotUsd }: WhyZerosModalProps) {
  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Why 20 zeros wins the jackpot"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="cyber-panel max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#ffb800]/35"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#ffb800]" />
            <h2 className="font-mono text-sm font-extrabold uppercase tracking-wider text-white">
              Why {targetZeros} Zeros Wins ${Math.round(jackpotUsd).toLocaleString()}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close guide"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs leading-relaxed text-slate-300">
          {/* Step 1: The Digital Safe */}
          <div className="rounded-xl border border-white/10 bg-black/50 p-4">
            <div className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase text-[#00e5ff]">
              <Lock className="h-3.5 w-3.5" /> 1. Every ticket is a random 64-character code
            </div>
            <p className="mt-1.5 text-slate-300">
              Each character can be one of <strong className="text-white">16 symbols</strong> (
              <span className="font-mono text-[#00e5ff]">0–9</span> or{' '}
              <span className="font-mono text-[#00e5ff]">a–f</span>). Nobody can predict the code
              — your device just tries millions of combinations per second.
            </p>
          </div>

          {/* Step 2: 16x rarer per zero */}
          <div className="rounded-xl border border-white/10 bg-black/50 p-4">
            <div className="font-mono text-xs font-extrabold uppercase text-[#22ff88]">
              2. Every extra zero at the start is 16× rarer
            </div>
            <p className="mt-1 text-slate-400">
              Think of rolling a 16-sided die and landing on <strong className="text-white">0</strong>{' '}
              over and over in a row:
            </p>

            <div className="mt-3 space-y-1.5 font-mono text-[11px]">
              {LADDER_EXAMPLES.map((row) => (
                <div
                  key={row.zeros}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0b0e17] px-3 py-1.5"
                >
                  <div className="truncate">
                    <span className="font-extrabold" style={{ color: row.color }}>
                      {row.prefix}
                    </span>
                    <span className="text-slate-500">{row.tail}</span>
                  </div>
                  <span className="shrink-0 font-bold text-slate-200">{row.rarity}</span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#ffb800]/60 bg-[#ffb800]/12 px-3 py-2">
                <div className="truncate">
                  <span className="font-black text-[#ffe066]">
                    {'0'.repeat(Math.min(targetZeros, 20))}
                  </span>
                  <span className="text-amber-200/60">…</span>
                </div>
                <span className="flex shrink-0 items-center gap-1 font-extrabold text-[#ffe066]">
                  <Trophy className="h-3 w-3" /> JACKPOT!
                </span>
              </div>
            </div>
          </div>

          {/* Step 3: Why 20 specifically */}
          <div className="rounded-xl border border-white/10 bg-black/50 p-4">
            <div className="font-mono text-xs font-extrabold uppercase text-[#ffb800]">
              3. Why {targetZeros} zeros specifically?
            </div>
            <p className="mt-1.5 text-slate-300">
              Bitcoin automatically adjusts how many zeros are required so that across{' '}
              <strong className="text-white">every computer on Earth combined</strong>, only{' '}
              <strong className="text-[#ffe066]">one winning ticket</strong> is found every ~10
              minutes. Right now that target is{' '}
              <strong className="text-white">{targetZeros} leading zeros</strong> — and whoever
              hits it first wins the entire block reward!
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl bg-[#ffb800] px-5 font-mono text-xs font-black uppercase text-[#05060a] transition hover:brightness-110"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
