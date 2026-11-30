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

  const activeAddress =
    tab === 'external'
      ? externalDraft.trim()
      : walletStore.generated.address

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
      '=== BITCOIN WALLET BACKUP (KEEP SECRET & OFFLINE!) ===',
      '',
      'WARNING: Anyone with these 12 words can steal 100% of the Bitcoin in this wallet.',
      'NEVER share them, NEVER paste them on unknown websites, and NEVER send them to anyone.',
      '',
      'Your 12 Secret Recovery Words (in exact order):',
      words.map((w, i) => `${String(i + 1).padStart(2, ' ')}. ${w}`).join('\n'),
      '',
      `Bitcoin Address (BIP84 Native SegWit): ${walletStore.generated.address}`,
      `Derivation Path: ${walletStore.generated.derivationPath}`,
      '',
      'HOW TO ACCESS & MOVE YOUR FUNDS IN ANOTHER WALLET:',
      '1. Download BlueWallet (iOS/Android) or Sparrow Wallet (Mac/Windows/Linux).',
      '2. Choose "Import Wallet" (NOT "Create New Wallet").',
      '3. Type these 12 words in exact order. Your balance will appear immediately.',
    ].join('\n')

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `bitcoin-wallet-backup-${walletStore.generated.address.slice(-6)}.txt`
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
      aria-label="Payout Wallet & Funds"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-md sm:p-4"
      onClick={onClose}
    >
      <div
        className="cyber-panel max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#00e5ff]/35"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#0c101a]/95 px-5 py-4 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <Wallet className="h-4 w-4 text-[#00e5ff]" />
            <h2 className="font-mono text-sm font-extrabold uppercase tracking-wider text-white">
              Your Payout Wallet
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
          {/* 1. MODE SELECTOR TABS */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-black/60 p-1">
            <button
              type="button"
              onClick={switchToGenerated}
              className={`min-h-[42px] rounded-lg px-3 font-mono text-xs font-extrabold transition ${
                tab === 'generated'
                  ? 'bg-[#00e5ff] text-[#05060a]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Browser Wallet (Auto)
            </button>
            <button
              type="button"
              onClick={() => setTab('external')}
              className={`min-h-[42px] rounded-lg px-3 font-mono text-xs font-extrabold transition ${
                tab === 'external'
                  ? 'bg-[#22ff88] text-[#05060a]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Use My Own Wallet
            </button>
          </div>

          {/* 2. LIVE ON-CHAIN BALANCE CARD */}
          <div className="rounded-xl border border-white/12 bg-black/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Live On-Chain Balance
                </span>
                {tab === 'generated' ? (
                  walletStore.generated.backedUp ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#22ff88]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#22ff88]">
                      <ShieldCheck className="h-3 w-3" /> BACKED UP
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#ffb800]/20 px-2 py-0.5 font-mono text-[10px] font-bold text-[#ffe066]">
                      <AlertTriangle className="h-3 w-3" /> BACK UP 12 WORDS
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
                      <RefreshCw className={`h-3 w-3 ${loadingBal ? 'animate-spin text-[#00e5ff]' : ''}`} />
                      Refresh
                    </button>
                    <a
                      href={`https://mempool.space/address/${encodeURIComponent(activeAddress)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 font-mono text-[10px] font-bold text-[#00e5ff] transition hover:bg-white/10"
                    >
                      Explorer <ExternalLink className="h-3 w-3" />
                    </a>
                  </>
                )}
              </div>
            </div>

            {/* Balance Readout */}
            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="font-mono text-2xl font-black text-white tabular-nums sm:text-3xl">
                  {totalBtc.toFixed(8)} <span className="text-base text-[#ffb800]">BTC</span>
                </div>
                <div className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
                  ≈ ${totalUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
                  {unconfirmedBtc !== 0 && (
                    <span className="ml-2 text-[#00e5ff]">
                      ({unconfirmedBtc > 0 ? '+' : ''}
                      {unconfirmedBtc.toFixed(8)} pending)
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right font-mono text-[11px] text-slate-400">
                <div>{balance ? `${balance.txCount} transactions` : '—'}</div>
                <div className="text-[10px] text-slate-500">
                  {currentUsedAddress === activeAddress ? 'Active payout address' : 'Not saved yet'}
                </div>
              </div>
            </div>

            {balance?.error && (
              <p className="mt-2 font-mono text-[11px] text-[#ffb800]">{balance.error}</p>
            )}

            {/* Active Address Box */}
            {tab === 'generated' && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090c14] px-3 py-2">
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

          {/* 3A. GENERATED BROWSER WALLET TAB */}
          {tab === 'generated' ? (
            <>
              {/* Anti-Rug Plain-English Safety Rules */}
              <div className="rounded-xl border border-[#ffb800]/35 bg-[#ffb800]/[0.07] p-4 text-xs leading-relaxed text-amber-100/95">
                <div className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase text-[#ffe066]">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  Read This So You Don&apos;t Lose Money or Get Scammed
                </div>
                <ul className="mt-2 space-y-1.5 text-slate-200">
                  <li>
                    <strong className="text-white">1. Created only on YOUR device:</strong> This
                    site generated a real Bitcoin wallet inside your browser.{' '}
                    <strong className="text-[#ffe066]">We never see your secret words</strong> and
                    cannot recover them if you clear browser data.
                  </li>
                  <li>
                    <strong className="text-white">2. NEVER share your 12 words:</strong> Anyone
                    with your 12 words owns 100% of the wallet. Real support will{' '}
                    <strong className="text-[#ff6b9d]">NEVER</strong> DM you or ask for them.
                  </li>
                  <li>
                    <strong className="text-white">3. Write them on paper:</strong> Don&apos;t
                    screenshot or email them. Paper cannot be hacked.
                  </li>
                </ul>
              </div>

              {/* Secret 12 Words Safe Export Box */}
              <div className="rounded-xl border border-white/12 bg-black/55 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase text-white">
                    <KeyRound className="h-4 w-4 text-[#00e5ff]" />
                    12 Secret Recovery Words
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevealSeed((v) => !v)}
                    className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#00e5ff]/45 bg-[#00e5ff]/15 px-3 font-mono text-[11px] font-extrabold text-[#00e5ff] transition hover:bg-[#00e5ff]/25"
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
                          className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0c111e] px-2.5 py-2 font-mono text-xs"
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
                            <Copy className="h-3.5 w-3.5" /> Copy Words
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadBackup}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 font-mono text-xs font-bold text-slate-200 transition hover:bg-white/12"
                      >
                        <Download className="h-3.5 w-3.5" /> Download .txt
                      </button>
                      {!walletStore.generated.backedUp && (
                        <button
                          type="button"
                          onClick={markBackedUp}
                          className="ml-auto flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#22ff88] px-3.5 font-mono text-xs font-black text-[#05060a] transition hover:brightness-110"
                        >
                          <Check className="h-3.5 w-3.5" /> I Saved Them
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">
                    Hidden for your privacy. Make sure nobody is looking at your screen before
                    revealing.
                  </p>
                )}
              </div>

              {/* Step-by-step Beginner Move-Funds / Cash-Out Guide */}
              <div className="rounded-xl border border-white/12 bg-black/45">
                <button
                  type="button"
                  onClick={() => setShowMoveGuide((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase text-[#22ff88]">
                    <ArrowRight className="h-3.5 w-3.5" />
                    How to Move Winning Funds to Cash / Another Wallet
                  </span>
                  {showMoveGuide ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>

                {showMoveGuide && (
                  <ol className="space-y-2.5 border-t border-white/10 px-4 py-3.5 text-xs leading-relaxed text-slate-300">
                    <li>
                      <strong className="text-white">Step 1 — Get a trusted free wallet app:</strong>{' '}
                      Install <strong className="text-[#00e5ff]">BlueWallet</strong> (iPhone /
                      Android) or <strong className="text-[#00e5ff]">Sparrow Wallet</strong>{' '}
                      (Mac / Windows). Only download from the official app store or website.
                    </li>
                    <li>
                      <strong className="text-white">Step 2 — Import your 12 words:</strong> Open
                      the app, tap <strong className="text-white">&quot;Import Wallet&quot;</strong>{' '}
                      (NOT &quot;Create New&quot;), and type in your 12 Secret Words in exact order.
                    </li>
                    <li>
                      <strong className="text-white">Step 3 — Your money appears instantly:</strong>{' '}
                      You&apos;ll see this exact <span className="font-mono text-slate-200">bc1q…</span>{' '}
                      address and balance inside the app. From there you can send it to an exchange
                      (like Coinbase or Kraken) to withdraw to your bank, or hold it safely forever.
                    </li>
                  </ol>
                )}
              </div>

              {/* Optional Regenerate Wallet (guarded) */}
              <div className="flex items-center justify-between pt-1">
                {!confirmRegenerate ? (
                  <button
                    type="button"
                    onClick={() => setConfirmRegenerate(true)}
                    className="font-mono text-[11px] text-slate-500 transition hover:text-[#ff6b9d]"
                  >
                    Generate a brand-new wallet…
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#ff6b9d]">
                    <span>Old 12 words will be erased from this browser!</span>
                    <button
                      type="button"
                      onClick={handleRegenerateWallet}
                      className="rounded-lg bg-[#ff2a6d] px-2.5 py-1 font-mono text-[11px] font-bold text-white"
                    >
                      Replace Wallet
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
            /* 3B. BRING YOUR OWN WALLET ADDRESS TAB */
            <div className="space-y-4 rounded-xl border border-white/12 bg-black/55 p-4">
              <div className="rounded-lg border border-[#22ff88]/30 bg-[#22ff88]/10 p-3 text-xs text-emerald-100">
                <strong className="text-[#22ff88]">Zero-risk mode:</strong> Paste only your{' '}
                <strong>public receive address</strong> (from Coinbase, Ledger, BlueWallet,
                Phantom, etc.). Never paste seed words here — a public address can only{' '}
                <em>receive</em> money, never spend it.
              </div>

              <div>
                <label
                  htmlFor="external-btc-addr"
                  className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  Your Bitcoin Receive Address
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
                    <span className="font-bold text-[#22ff88]">VALID BITCOIN ADDRESS ✓</span>
                  ) : (
                    <span className="text-[#ffb800]">
                      Must be a valid Bitcoin address starting with bc1, 1, or 3
                    </span>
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
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#22ff88] px-5 font-mono text-xs font-black uppercase text-[#05060a] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Check className="h-3.5 w-3.5" /> Use This Address
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
