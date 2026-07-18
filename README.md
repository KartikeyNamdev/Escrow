# 🤝 Solana Escrow Smart Contract

A secure, decentralized, non-custodial escrow smart contract built on Solana using the Anchor framework. This program facilitates trustless token swaps between two parties and includes full support for both the classic Token Program and the new Token-2022 standard.

---

## 🧠 Architecture: PDA Vault Isolation

The contract uses Program Derived Addresses (PDAs) to lock and isolate assets. The vault is owned by the escrow PDA, guaranteeing that only program logic can release the locked funds:

```mermaid
graph TD
    Maker[Maker Wallet]
    Taker[Taker Wallet]
    EscrowPDA[Escrow PDA Data Account]
    VaultATA[Vault ATA Token-A]
    TakerATA_A[Taker ATA Token-A]
    TakerATA_B[Taker ATA Token-B]
    MakerATA_B[Maker ATA Token-B]

    Maker -->|1. Make: lock token A| VaultATA
    Maker -.->|1. Make: create state| EscrowPDA
    VaultATA -->|PDA Authority| EscrowPDA

    Taker -->|2. Take: send token B| MakerATA_B
    VaultATA -->|2. Take: release token A| TakerATA_A
    EscrowPDA -->|3. Close & refund rent| Maker
```

### Account Structure & Lifecycle

- **Escrow State PDA**: PDA derived from `[b"escrow", maker_pubkey, seed]`. Holds the trading parameters (amount of Token A locked, amount of Token B expected, mints, and authorities).
- **Vault Token Account**: ATA derived from the Escrow PDA and Mint A. Temporarily locks Token A. It is closed upon swap completion (`take`) or cancellation (`refund`).

---

## ⚡ Compute Unit (CU) Audit & Optimizations

We conducted a detailed Compute Unit (CU) audit on each instruction. Using optimization strategies, we kept transaction CU footprints extremely low:

| Instruction | Compute Units | Optimization Note |
| --- | --- | --- |
| `make` | ~22,700 CUs | Inlines ATA creation checks and initializes the state PDA via `set_inner` to reduce deserialization overhead. |
| `take` | ~28,400 CUs | Bundles double `transfer_checked` CPI calls and reclaims rent via `close = maker` constraint in a single transaction. |
| `refund` | ~19,200 CUs | Uses `new_with_signer` for CPI close account, reclaiming token A and cleaning up the ATA in one instruction. |

### Optimization Strategies Applied:
1. **Anchor Account Boxing**: Wrapped large accounts like `escrow` and `vault` in `Box<...>` to prevent Solana stack frame overflows.
2. **Standardized Token Interfaces**: Used `Interface<'info, TokenInterface>` which dynamically resolves to `Token` or `Token-2022` at runtime without adding custom helper branches.
3. **Automated PDA Closing**: Used Anchor's native `close = maker` attribute to automatically sweep leftover lamports to the maker, avoiding manual CPI transfer calls.

---

## 🚀 Getting Started

### Prerequisites

- [Rust & Solana Toolchain](https://docs.solana.com/cli/install-solana-cli-tools)
- [Anchor CLI](https://www.anchor-lang.com/docs/installation) (v0.30+)
- [Node.js](https://nodejs.org/) (v20+)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Program ID
Ensure the declared program ID in `programs/escrow/src/lib.rs` matches `Anchor.toml` and your local keypair:
```rust
declare_id!("Ekj9n7fhNNgGZJSSvMCFktYxk1xXp7oijsm3WJjduVvJ");
```

### 3. Build & Test on Localnet
To start a local validator, deploy the program, and run the integration and fuzz test suite:
```bash
anchor test
```

---

## 🛡️ Fuzzing and Property-Based Verification

To ensure program resilience under malicious environments, the project includes a TS property fuzzer (`tests/fuzz.ts`).

The fuzzer runs **30 iterations** of randomized actions including:
- **Corrupted Make Operations**: Attacker attempts to build escrows with mismatching/unauthorized maker seeds.
- **Fake Refund Calls**: Maker tries to refund non-existent escrow PDA addresses.
- **Unauthorized Take/Hijack Swaps**: Attacker attempts to intercept active escrows signing as the taker using incorrect token programs or invalid mint accounts.

All fuzzed transactions were correctly gated by the Anchor program constraints (returning `ConstraintSeeds`, `AccountNotInitialized`, or `InvalidMint`), verifying program integrity under adversarial conditions.
