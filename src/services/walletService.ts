import { HDKey } from '@scure/bip32'
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { p2wpkh } from '@scure/btc-signer'

export type WalletMode = 'generated' | 'external'

export interface GeneratedWallet {
  mnemonic: string // 12 standard BIP39 English words
  address: string // Standard BIP84 Native SegWit bc1q... address (m/84'/0'/0'/0/0)
  derivationPath: string
  createdAt: number
  backedUp: boolean
}

export interface WalletStore {
  mode: WalletMode
  generated: GeneratedWallet
  externalAddress: string
}

export interface AddressBalanceInfo {
  address: string
  confirmedSats: number
  unconfirmedSats: number
  totalReceivedSats: number
  txCount: number
  fetchedAt: number
  error?: string
}

const WALLET_STORAGE_KEY = 'cyber_jackpot_self_custody_wallet_v1'
export const BIP84_PATH = "m/84'/0'/0'/0/0"

/**
 * Derives the standard BIP84 Native SegWit (bc1q...) mainnet Bitcoin address
 * from a 12-word BIP39 mnemonic. Compatible with BlueWallet, Electrum, Sparrow,
 * Trust Wallet, Phantom, Ledger, Trezor, etc.
 */
export function deriveBip84Address(mnemonic: string): string {
  const seed = mnemonicToSeedSync(mnemonic.trim())
  const root = HDKey.fromMasterSeed(seed)
  const child = root.derive(BIP84_PATH)
  if (!child.publicKey) {
    throw new Error('Failed to derive public key')
  }
  const payment = p2wpkh(child.publicKey)
  if (!payment.address) {
    throw new Error('Failed to derive Bech32 address')
  }
  return payment.address
}

/**
 * Generates a brand-new cryptographically secure 12-word Bitcoin wallet locally in the browser.
 * Private entropy NEVER leaves the user's device.
 */
export function createFreshWallet(): GeneratedWallet {
  const mnemonic = generateMnemonic(wordlist, 128)
  const address = deriveBip84Address(mnemonic)
  return {
    mnemonic,
    address,
    derivationPath: BIP84_PATH,
    createdAt: Date.now(),
    backedUp: false,
  }
}

export function isValidBitcoinAddress(addr: string): boolean {
  const s = addr.trim()
  return /^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(s)
}

export function loadOrCreateWalletStore(): WalletStore {
  try {
    const raw = localStorage.getItem(WALLET_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WalletStore>
      if (
        parsed.generated &&
        typeof parsed.generated.mnemonic === 'string' &&
        validateMnemonic(parsed.generated.mnemonic, wordlist)
      ) {
        // Re-verify address matches mnemonic on load (anti-tamper check)
        const verifiedAddress = deriveBip84Address(parsed.generated.mnemonic)
        const store: WalletStore = {
          mode: parsed.mode === 'external' && parsed.externalAddress ? 'external' : 'generated',
          generated: {
            mnemonic: parsed.generated.mnemonic,
            address: verifiedAddress,
            derivationPath: BIP84_PATH,
            createdAt: parsed.generated.createdAt || Date.now(),
            backedUp: Boolean(parsed.generated.backedUp),
          },
          externalAddress: typeof parsed.externalAddress === 'string' ? parsed.externalAddress : '',
        }
        return store
      }
    }
  } catch {
    // Fall through to fresh wallet creation
  }

  const fresh: WalletStore = {
    mode: 'generated',
    generated: createFreshWallet(),
    externalAddress: '',
  }
  saveWalletStore(fresh)
  return fresh
}

export function saveWalletStore(store: WalletStore): void {
  try {
    localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(store))
  } catch {
    // ignore storage errors
  }
}

export function getActivePayoutAddress(store: WalletStore): string {
  if (store.mode === 'external' && isValidBitcoinAddress(store.externalAddress)) {
    return store.externalAddress.trim()
  }
  return store.generated.address
}

interface MempoolAddressResponse {
  address: string
  chain_stats: {
    funded_txo_sum: number
    spent_txo_sum: number
    tx_count: number
  }
  mempool_stats: {
    funded_txo_sum: number
    spent_txo_sum: number
    tx_count: number
  }
}

/**
 * Fetches live real-time on-chain & mempool BTC balance for any Bitcoin address via mempool.space.
 */
export async function fetchAddressBalance(address: string): Promise<AddressBalanceInfo> {
  const clean = address.trim()
  if (!isValidBitcoinAddress(clean)) {
    return {
      address: clean,
      confirmedSats: 0,
      unconfirmedSats: 0,
      totalReceivedSats: 0,
      txCount: 0,
      fetchedAt: Date.now(),
      error: 'Enter a valid Bitcoin address to check balance.',
    }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 7000)
  try {
    const res = await fetch(`https://mempool.space/api/address/${encodeURIComponent(clean)}`, {
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = (await res.json()) as MempoolAddressResponse
    const confirmedSats = data.chain_stats.funded_txo_sum - data.chain_stats.spent_txo_sum
    const unconfirmedSats = data.mempool_stats.funded_txo_sum - data.mempool_stats.spent_txo_sum
    return {
      address: clean,
      confirmedSats,
      unconfirmedSats,
      totalReceivedSats: data.chain_stats.funded_txo_sum + data.mempool_stats.funded_txo_sum,
      txCount: data.chain_stats.tx_count + data.mempool_stats.tx_count,
      fetchedAt: Date.now(),
    }
  } catch {
    return {
      address: clean,
      confirmedSats: 0,
      unconfirmedSats: 0,
      totalReceivedSats: 0,
      txCount: 0,
      fetchedAt: Date.now(),
      error: 'Could not reach Bitcoin network right now. Try refreshing.',
    }
  } finally {
    clearTimeout(timer)
  }
}
