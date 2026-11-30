import { Check, Wallet, X } from 'lucide-react'
import { useState } from 'react'

interface WalletModalProps {
  open: boolean
  onClose: () => void
  address: string
  onSave: (addr: string) => void
}

export function WalletModal({ open, onClose, address, onSave }: WalletModalProps) {
  const [draft, setDraft] = useState(address)

  if (!open) return null

  const valid = /^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(draft.trim())

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Payout Wallet"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="cyber-panel w-full max-w-md overflow-hidden rounded-2xl border border-[#00e5ff]/30"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#00e5ff]" />
            <h2 className="font-mono text-sm font-extrabold uppercase tracking-wider text-white">
              Payout Wallet
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close payout wallet dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs leading-relaxed text-slate-300">
            Winning ticket sends 99% of the jackpot directly to this Bitcoin wallet.
          </p>

          <div>
            <label
              htmlFor="payout-wallet-input"
              className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400"
            >
              Bitcoin address
            </label>
            <input
              id="payout-wallet-input"
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="bc1q..."
              className="w-full rounded-xl border border-white/15 bg-black/70 px-3.5 py-2.5 font-mono text-xs text-white outline-none transition focus:border-[#00e5ff]"
            />
            <div className="mt-1.5 font-mono text-[11px]">
              {valid ? (
                <span className="font-bold text-[#22ff88]">VALID ADDRESS</span>
              ) : (
                <span className="text-[#ffb800]">Starts with bc1, 1, or 3</span>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl px-4 font-mono text-xs font-bold text-slate-400 transition hover:bg-white/5 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft.trim() || address)
                onClose()
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#00e5ff] px-5 font-mono text-xs font-extrabold uppercase text-[#05060a] transition hover:brightness-110"
            >
              <Check className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
