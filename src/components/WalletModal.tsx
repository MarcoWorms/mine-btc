import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import {
  createFreshWallet,
  fetchAddressBalance,
  getActivePayoutAddress,
  isValidBitcoinAddress,
  type AddressBalanceInfo,
  type WalletStore,
} from '../services/walletService'

interface WalletModalProps {
  open: boolean
  onClose: () => void
  walletStore: WalletStore
  onUpdateStore: (next: WalletStore) => void
  btcPriceUsd: number
}

export function WalletModal({
  open,
  onClose,
  walletStore,
  onUpdateStore,
  btcPriceUsd,
}: WalletModalProps) {
  const [tab, setTab] = useState<'generated' | 'external'>(walletStore.mode)
  const [externalDraft, setExternalDraft] = useState(walletStore.externalAddress)
  const [revealSeed, setRevealSeed] = useState(false)
  const [showMoveGuide, setShowMoveGuide] = useState(false)
  const [confirmRegenerate, setConfirmRegenerate] = useState(false)
  const [copiedAddr, setCopiedAddr] = useState(false)
  const [copiedSeed, setCopiedSeed] = useState(false)

  const [balance, setBalance] = useState<AddressBalanceInfo | null>(null)
  const [loadingBal, setLoadingBal] = useState(false)

  const activeAddress = tab === 'external' ? externalDraft.trim() : walletStore.generated.address

  const loadBalance = useCallback(async (addr: string) => {
    if (!isValidBitcoinAddress(addr)) {
      setBalance(null)
      return
    }
    setLoadingBal(true)
    try {
      const info = await fetchAddressBalance(addr)
      setBalance(info)
    } finally {
      setLoadingBal(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    if (isValidBitcoinAddress(activeAddress)) {
      loadBalance(activeAddress)
    } else {
      setBalance(null)
    }
  }, [open, activeAddress, loadBalance])

  if (!open) return null

  const words = walletStore.generated.mnemonic.split(' ')
  const externalValid = isValidBitcoinAddress(externalDraft)
  const confirmedBtc = (balance?.confirmedSats ?? 0) / 1e8
  const unconfirmedBtc = (balance?.unconfirmedSats ?? 0) / 1e8
  const totalBtc = confirmedBtc + unconfirmedBtc
  const totalUsd = totalBtc * btcPriceUsd

  const handleCopyAddress = async () => {
    if (!activeAddress) return
    try {
      await navigator.clipboard.writeText(activeAddress)
      setCopiedAddr(true)
      setTimeout(() => setCopiedAddr(false), 1800)
    } catch {
      // ignore
    }
  }

  const handleCopySeed = async () => {
    try {
      await navigator.clipboard.writeText(walletStore.generated.mnemonic)
      setCopiedSeed(true)
      setTimeout(() => setCopiedSeed(false), 2000)
    } catch {
      // ignore
    }
  }

  const handleDownloadBackup = () => {
    const text = [
      '=== BITCOIN WALLET BACKUP (KEEP SECRET!) ===',
      '',
      'WARNING: Anyone with these 12 words can take all Bitcoin in this wallet.',
      'Never share them with anyone.',
      '',
      'Your 12 Secret Words (in exact order):',
      words.map((w, i) => `${String(i + 1).padStart(2, ' ')}. ${w}`).join('\n'),
      '',
      `Bitcoin Address: ${walletStore.generated.address}`,
      `Path: ${walletStore.generated.derivationPath}`,
      '',
      'HOW TO MOVE YOUR BITCOIN:',
      '1. Get BlueWallet (phone) or Sparrow Wallet (computer).',
      '2. Tap "Import Wallet" (not "Create New").',
      '3. Type these 12 words in order. Your Bitcoin will appear.',
    ].join('\n')

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `bitcoin-backup-${walletStore.generated.address.slice(-6)}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const markBackedUp = () => {
    onUpdateStore({
      ...walletStore,
      generated: { ...walletStore.generated, backedUp: true },
    })
  }

  const switchToGenerated = () => {
    setTab('generated')
    onUpdateStore({ ...walletStore, mode: 'generated' })
  }

  const saveExternalAddress = () => {
    const clean = externalDraft.trim()
    if (!isValidBitcoinAddress(clean)) return
    onUpdateStore({
      ...walletStore,
      mode: 'external',
      externalAddress: clean,
    })
  }

  const handleRegenerateWallet = () => {
    const fresh = createFreshWallet()
    onUpdateStore({
      ...walletStore,
      mode: 'generated',
      generated: fresh,
    })
    setRevealSeed(false)
    setConfirmRegenerate(false)
  }

  const currentUsedAddress = getActivePayoutAddress(walletStore)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Your Bitcoin Wallet"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-md sm:p-4"
      onClick={onClose}
    >
      <div
        className="cyber-panel max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#f7931a]/40"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#0d1018]/95 px-5 py-4 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <Wallet className="h-4 w-4 text-[#f7931a]" />
            <h2 className="font-mono text-sm font-extrabold uppercase tracking-wider text-white">
              Your Bitcoin Wallet
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close wallet dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* 1. MODE TABS */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-black/60 p-1">
            <button
              type="button"
              onClick={switchToGenerated}
              className={`min-h-[42px] rounded-lg px-3 font-mono text-xs font-extrabold transition ${
                tab === 'generated'
                  ? 'bg-[#f7931a] text-[#06070b]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Auto Wallet
            </button>
            <button
              type="button"
              onClick={() => setTab('external')}
              className={`min-h-[42px] rounded-lg px-3 font-mono text-xs font-extrabold transition ${
                tab === 'external'
                  ? 'bg-[#22ff88] text-[#06070b]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              My Own Address
            </button>
          </div>

          {/* 2. LIVE BALANCE CARD */}
          <div className="rounded-xl border border-white/12 bg-black/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Wallet Balance
                </span>
                {tab === 'generated' ? (
                  walletStore.generated.backedUp ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#22ff88]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#22ff88]">
                      <ShieldCheck className="h-3 w-3" /> SAVED
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#f7931a]/20 px-2 py-0.5 font-mono text-[10px] font-bold text-[#ffd166]">
                      <AlertTriangle className="h-3 w-3" /> SAVE 12 WORDS
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#22ff88]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#22ff88]">
                    <ShieldCheck className="h-3 w-3" /> RECEIVE ONLY
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {isValidBitcoinAddress(activeAddress) && (
                  <>
                    <button
                      type="button"
                      onClick={() => loadBalance(activeAddress)}
                      className="flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 font-mono text-[10px] font-bold text-slate-300 transition hover:text-white"
                      title="Refresh balance"
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingBal ? 'animate-spin text-[#f7931a]' : ''}`} />
                      Refresh
                    </button>
                    <a
                      href={`https://mempool.space/address/${encodeURIComponent(activeAddress)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 font-mono text-[10px] font-bold text-[#f7931a] transition hover:bg-white/10"
                    >
                      Check <ExternalLink className="h-3 w-3" />
                    </a>
                  </>
                )}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="font-mono text-2xl font-black text-white tabular-nums sm:text-3xl">
                  {totalBtc.toFixed(8)} <span className="text-base text-[#f7931a]">BTC</span>
                </div>
                <div className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
                  ≈ ${totalUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
                  {unconfirmedBtc !== 0 && (
                    <span className="ml-2 text-[#00e5ff]">
                      ({unconfirmedBtc > 0 ? '+' : ''}
                      {unconfirmedBtc.toFixed(8)} incoming)
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right font-mono text-[11px] text-slate-400">
                <div>{balance ? `${balance.txCount} txs` : '—'}</div>
                <div className="text-[10px] text-slate-500">
                  {currentUsedAddress === activeAddress ? 'Active wallet' : 'Not saved yet'}
                </div>
              </div>
            </div>

            {balance?.error && (
              <p className="mt-2 font-mono text-[11px] text-[#ffd166]">{balance.error}</p>
            )}

            {tab === 'generated' && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090b12] px-3 py-2">
                <span className="truncate font-mono text-xs text-slate-200">
                  {walletStore.generated.address}
                </span>
                <button
                  type="button"
                  onClick={handleCopyAddress}
                  className="flex shrink-0 items-center gap-1 rounded-md bg-white/8 px-2 py-1 font-mono text-[10px] font-bold text-slate-200 transition hover:bg-white/15"
                >
                  {copiedAddr ? (
                    <>
                      <Check className="h-3 w-3 text-[#22ff88]" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* 3A. AUTO WALLET TAB */}
          {tab === 'generated' ? (
            <>
              <div className="rounded-xl border border-[#f7931a]/35 bg-[#f7931a]/[0.07] p-4 text-xs leading-relaxed text-slate-200">
                <div className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase text-[#ffd166]">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  Keep Your Money Safe
                </div>
                <ul className="mt-2 space-y-1.5">
                  <li>
                    <strong className="text-white">1. Made only on your device.</strong> We never
                    see your 12 words.
                  </li>
                  <li>
                    <strong className="text-white">2. Write them on paper.</strong> If you clear
                    this browser without them, the wallet is lost forever.
                  </li>
                  <li>
                    <strong className="text-white">3. Never share them.</strong> Anyone with your
                    12 words can steal all your Bitcoin. Real support will{' '}
                    <strong className="text-[#ff6b9d]">never</strong> ask for them.
                  </li>
                </ul>
              </div>

              {/* 12 Secret Words Export */}
              <div className="rounded-xl border border-white/12 bg-black/55 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase text-white">
                    <KeyRound className="h-4 w-4 text-[#f7931a]" />
                    12 Secret Words
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevealSeed((v) => !v)}
                    className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#f7931a]/50 bg-[#f7931a]/15 px-3 font-mono text-[11px] font-extrabold text-[#ffd166] transition hover:bg-[#f7931a]/25"
                  >
                    {revealSeed ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" /> Hide Words
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" /> Show 12 Words
                      </>
                    )}
                  </button>
                </div>

                {revealSeed ? (
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {words.map((word, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0d101b] px-2.5 py-2 font-mono text-xs"
                        >
                          <span className="text-[10px] text-slate-500">{idx + 1}.</span>
                          <span className="font-bold text-white">{word}</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopySeed}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 font-mono text-xs font-bold text-slate-200 transition hover:bg-white/12"
                      >
                        {copiedSeed ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#22ff88]" /> Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadBackup}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 font-mono text-xs font-bold text-slate-200 transition hover:bg-white/12"
                      >
                        <Download className="h-3.5 w-3.5" /> Save .txt
                      </button>
                      {!walletStore.generated.backedUp && (
                        <button
                          type="button"
                          onClick={markBackedUp}
                          className="ml-auto flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#22ff88] px-3.5 font-mono text-xs font-black text-[#06070b] transition hover:brightness-110"
                        >
                          <Check className="h-3.5 w-3.5" /> I Saved Them
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">
                    Hidden so nobody near you can see them.
                  </p>
                )}
              </div>

              {/* Simple Cashout / Move Guide */}
              <div className="rounded-xl border border-white/12 bg-black/45">
                <button
                  type="button"
                  onClick={() => setShowMoveGuide((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase text-[#22ff88]">
                    <ArrowRight className="h-3.5 w-3.5" />
                    How to Move Your Winnings
                  </span>
                  {showMoveGuide ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>

                {showMoveGuide && (
                  <ol className="space-y-2 border-t border-white/10 px-4 py-3.5 text-xs leading-relaxed text-slate-300">
                    <li>
                      <strong className="text-white">1. Get a free Bitcoin app:</strong> Download{' '}
                      <strong className="text-[#ffd166]">BlueWallet</strong> (phone) or{' '}
                      <strong className="text-[#ffd166]">Sparrow</strong> (computer).
                    </li>
                    <li>
                      <strong className="text-white">2. Import your 12 words:</strong> Open the app,
                      tap <strong className="text-white">Import Wallet</strong>, and type your 12
                      words in order.
                    </li>
                    <li>
                      <strong className="text-white">3. Send or cash out:</strong> Your Bitcoin
                      shows up right away. Send it anywhere or to an exchange like Coinbase or
                      Kraken to cash out.
                    </li>
                  </ol>
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                {!confirmRegenerate ? (
                  <button
                    type="button"
                    onClick={() => setConfirmRegenerate(true)}
                    className="font-mono text-[11px] text-slate-500 transition hover:text-[#ff6b9d]"
                  >
                    Make a new wallet…
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#ff6b9d]">
                    <span>Old 12 words will be deleted here!</span>
                    <button
                      type="button"
                      onClick={handleRegenerateWallet}
                      className="rounded-lg bg-[#ff2a6d] px-2.5 py-1 font-mono text-[11px] font-bold text-white"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRegenerate(false)}
                      className="rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] rounded-xl bg-white/10 px-4 font-mono text-xs font-bold text-white transition hover:bg-white/15"
                >
                  Done
                </button>
              </div>
            </>
          ) : (
            /* 3B. MY OWN ADDRESS TAB */
            <div className="space-y-4 rounded-xl border border-white/12 bg-black/55 p-4">
              <div className="rounded-lg border border-[#22ff88]/30 bg-[#22ff88]/10 p-3 text-xs text-emerald-100">
                <strong className="text-[#22ff88]">Safe mode:</strong> Paste your{' '}
                <strong>public Bitcoin receive address</strong> (from Coinbase, BlueWallet, Ledger,
                etc.). A receive address can only receive money—this site cannot spend it.
              </div>

              <div>
                <label
                  htmlFor="external-btc-addr"
                  className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  Bitcoin Receive Address
                </label>
                <input
                  id="external-btc-addr"
                  type="text"
                  value={externalDraft}
                  onChange={(e) => setExternalDraft(e.target.value)}
                  placeholder="bc1q... or 1... or 3..."
                  className="w-full rounded-xl border border-white/15 bg-black/75 px-3.5 py-2.5 font-mono text-xs text-white outline-none transition focus:border-[#22ff88]"
                />
                <div className="mt-1.5 font-mono text-[11px]">
                  {externalDraft.trim().length === 0 ? (
                    <span className="text-slate-500">Paste your public receive address above</span>
                  ) : externalValid ? (
                    <span className="font-bold text-[#22ff88]">VALID ADDRESS ✓</span>
                  ) : (
                    <span className="text-[#ffd166]">Must start with bc1, 1, or 3</span>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] rounded-xl px-4 font-mono text-xs font-bold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!externalValid}
                  onClick={() => {
                    saveExternalAddress()
                    onClose()
                  }}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#22ff88] px-5 font-mono text-xs font-black uppercase text-[#06070b] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Check className="h-3.5 w-3.5" /> Use Address
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
