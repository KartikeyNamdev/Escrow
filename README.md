# Solana Escrow Smart Contract

A secure, decentralized escrow smart contract built on Solana using the Anchor framework. This program facilitates trustless token exchanges between two parties and includes full support for both the classic Token Program and the new Token-2022 standard.

## Features

- **Trustless Exchange**: Swap tokens securely without an intermediary.
- **Token-2022 Support**: Built using `anchor-spl::token_interface`, meaning it supports both classic SPL tokens and the new Token-2022 extensions.
- **PDA Security**: Uses Program Derived Addresses (PDAs) to securely manage escrow state and hold funds in vaults.
- **Full Lifecycle**: Complete instruction set covering the entire escrow lifecycle (`Make`, `Take`, `Refund`).

## Program Instructions

### 1. Make
The `make` instruction initializes the escrow.
- Creates an Escrow PDA to store the trade terms (which tokens, how much is expected, who the maker is).
- Creates a Vault ATA (Associated Token Account) owned by the Escrow PDA.
- Transfers the Maker's "Token A" into the Vault.

### 2. Take
The `take` instruction finalizes the trade.
- Verifies that the Taker is depositing the exact amount of "Token B" expected by the Maker.
- Transfers "Token B" from the Taker to the Maker.
- Transfers "Token A" from the Vault to the Taker.
- Closes the Vault and Escrow accounts, refunding the rent to the Maker.

### 3. Refund
The `refund` instruction allows the Maker to cancel the trade.
- Transfers "Token A" back from the Vault to the Maker.
- Closes the Vault and Escrow accounts, refunding the rent to the Maker.

## Prerequisites

- [Rust](https://www.rust-lang.org/tools/install)
- [Solana CLI](https://docs.solana.com/cli/install-solana-cli-tools) (v1.18+)
- [Anchor CLI](https://www.anchor-lang.com/docs/installation) (v0.30+)
- [Node.js](https://nodejs.org/) & [Yarn](https://yarnpkg.com/)

## Project Structure

```text
escrow/
├── programs/escrow/
│   ├── src/
│   │   ├── instructions/
│   │   │   ├── make.rs      # Logic for creating escrows
│   │   │   ├── take.rs      # Logic for fulfilling escrows
│   │   │   └── refund.rs    # Logic for canceling escrows
│   │   ├── state.rs         # Escrow account data structure
│   │   ├── errors.rs        # Custom program error definitions
│   │   └── lib.rs           # Program entrypoint
├── tests/                   # Integration tests
└── Anchor.toml              # Anchor workspace configuration
```

## Setup and Deployment

1. **Clone the repository and install dependencies**
   ```bash
   yarn install
   ```

2. **Build the program**
   ```bash
   anchor build
   ```

3. **Deploy to Devnet**
   *Note: Ensure your `Anchor.toml` cluster is set to `devnet` and you have Devnet SOL.*
   ```bash
   anchor deploy
   ```

4. **Run Tests**
   ```bash
   anchor test
   ```

## State Architecture

**Escrow Account (`state.rs`)**
- `seed` (u64): Unique identifier to allow multiple escrows by the same maker.
- `bump` (u8): PDA bump seed for the escrow account.
- `maker` (Pubkey): The wallet address of the escrow creator.
- `receive` (u64): The exact amount of Token B the maker expects.
- `mint_a` (Pubkey): The token mint deposited by the maker.
- `mint_b` (Pubkey): The token mint expected from the taker.

## License
MIT License
