import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Escrow } from "../target/types/escrow";
import { PublicKey, Keypair, SystemProgram } from "@solana/web3.js";
import { 
  createMint, 
  getOrCreateAssociatedTokenAccount, 
  getAssociatedTokenAddress,
  mintTo, 
  TOKEN_PROGRAM_ID, 
  ASSOCIATED_TOKEN_PROGRAM_ID 
} from "@solana/spl-token";
import { assert } from "chai";

describe("escrow", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Escrow as Program<Escrow>;

  let mintA: PublicKey;
  let mintB: PublicKey;
  
  const maker = Keypair.generate();
  const taker = Keypair.generate();

  let makerAtaA: PublicKey;
  let makerAtaB: PublicKey;
  let takerAtaA: PublicKey;
  let takerAtaB: PublicKey;

  const seed = new anchor.BN(Math.floor(Math.random() * 100000));
  const amount = new anchor.BN(100);
  const receiveAmount = new anchor.BN(200);

  let escrowPda: PublicKey;
  let vaultAta: PublicKey;

  before(async () => {
    // Airdrop SOL to maker and taker
    const airdropMaker = await provider.connection.requestAirdrop(maker.publicKey, 10 * anchor.web3.LAMPORTS_PER_SOL);
    await provider.connection.confirmTransaction(airdropMaker);

    const airdropTaker = await provider.connection.requestAirdrop(taker.publicKey, 10 * anchor.web3.LAMPORTS_PER_SOL);
    await provider.connection.confirmTransaction(airdropTaker);

    // Create Mint A and Mint B
    mintA = await createMint(
      provider.connection,
      maker,
      maker.publicKey,
      null,
      6
    );

    mintB = await createMint(
      provider.connection,
      taker,
      taker.publicKey,
      null,
      6
    );

    // Create ATAs
    const makerAtaAInfo = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      maker,
      mintA,
      maker.publicKey
    );
    makerAtaA = makerAtaAInfo.address;

    const makerAtaBInfo = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      maker,
      mintB,
      maker.publicKey
    );
    makerAtaB = makerAtaBInfo.address;

    const takerAtaAInfo = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      taker,
      mintA,
      taker.publicKey
    );
    takerAtaA = takerAtaAInfo.address;

    const takerAtaBInfo = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      taker,
      mintB,
      taker.publicKey
    );
    takerAtaB = takerAtaBInfo.address;

    // Mint token A to maker and token B to taker
    await mintTo(
      provider.connection,
      maker,
      mintA,
      makerAtaA,
      maker.publicKey,
      1000
    );

    await mintTo(
      provider.connection,
      taker,
      mintB,
      takerAtaB,
      taker.publicKey,
      1000
    );

    // Find PDA for escrow
    [escrowPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        seed.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    // Find PDA/ATA for vault
    vaultAta = await getAssociatedTokenAddress(
      mintA,
      escrowPda,
      true
    );
  });

  it("Executes Make flow successfully", async () => {
    await program.methods
      .make(seed, amount, receiveAmount)
      .accounts({
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: makerAtaA,
        escrow: escrowPda,
        vault: vaultAta,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    // Verify vault has the locked token A amount
    const vaultAccount = await provider.connection.getTokenAccountBalance(vaultAta);
    assert.strictEqual(vaultAccount.value.amount, "100");

    // Verify escrow PDA state fields
    const escrowState = await program.account.escrow.fetch(escrowPda);
    assert.strictEqual(escrowState.maker.toBase58(), maker.publicKey.toBase58());
    assert.strictEqual(escrowState.mintA.toBase58(), mintA.toBase58());
    assert.strictEqual(escrowState.mintB.toBase58(), mintB.toBase58());
    assert.strictEqual(escrowState.recieve.toString(), "200");
  });

  it("Executes Take flow successfully", async () => {
    await program.methods
      .take(seed)
      .accounts({
        taker: taker.publicKey,
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        takerAtaA: takerAtaA,
        takerAtaB: takerAtaB,
        makerAtaB: makerAtaB,
        escrow: escrowPda,
        vault: vaultAta,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([taker])
      .rpc();

    // Verify taker has received the token A amount
    const takerBalanceA = await provider.connection.getTokenAccountBalance(takerAtaA);
    assert.strictEqual(takerBalanceA.value.amount, "100");

    // Verify maker has received the token B amount
    const makerBalanceB = await provider.connection.getTokenAccountBalance(makerAtaB);
    assert.strictEqual(makerBalanceB.value.amount, "200");

    // Verify escrow account is closed (should throw error on fetch)
    try {
      await program.account.escrow.fetch(escrowPda);
      assert.fail("Escrow account should be closed");
    } catch (err: any) {
      assert.include(err.message, "Account does not exist");
    }
  });

  it("Executes Refund flow successfully", async () => {
    // Create new escrow seed/PDA for refund test
    const refundSeed = new anchor.BN(Math.floor(Math.random() * 100000) + 100000);
    const [refundEscrowPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        refundSeed.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    const refundVaultAta = await getAssociatedTokenAddress(
      mintA,
      refundEscrowPda,
      true
    );

    // 1. Make
    await program.methods
      .make(refundSeed, amount, receiveAmount)
      .accounts({
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: makerAtaA,
        escrow: refundEscrowPda,
        vault: refundVaultAta,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    // 2. Refund
    await program.methods
      .refund(refundSeed)
      .accounts({
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: makerAtaA,
        escrow: refundEscrowPda,
        vault: refundVaultAta,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    // Verify escrow account is closed
    try {
      await program.account.escrow.fetch(refundEscrowPda);
      assert.fail("Refunded escrow account should be closed");
    } catch (err: any) {
      assert.include(err.message, "Account does not exist");
    }
  });
});
