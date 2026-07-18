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

describe("escrow fuzzing and property tests", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Escrow as Program<Escrow>;

  let mintA: PublicKey;
  let mintB: PublicKey;
  
  const maker = Keypair.generate();
  const taker = Keypair.generate();
  const attacker = Keypair.generate();

  let makerAtaA: PublicKey;
  let makerAtaB: PublicKey;
  let takerAtaA: PublicKey;
  let takerAtaB: PublicKey;
  let attackerAtaA: PublicKey;

  before(async () => {
    // Airdrop SOL
    for (const user of [maker, taker, attacker]) {
      const airdrop = await provider.connection.requestAirdrop(user.publicKey, 5 * anchor.web3.LAMPORTS_PER_SOL);
      await provider.connection.confirmTransaction(airdrop);
    }

    // Create Mints
    mintA = await createMint(provider.connection, maker, maker.publicKey, null, 6);
    mintB = await createMint(provider.connection, taker, taker.publicKey, null, 6);

    // Create ATAs
    makerAtaA = await getOrCreateAssociatedTokenAccount(provider.connection, maker, mintA, maker.publicKey).then(r => r.address);
    makerAtaB = await getOrCreateAssociatedTokenAccount(provider.connection, maker, mintB, maker.publicKey).then(r => r.address);
    takerAtaA = await getOrCreateAssociatedTokenAccount(provider.connection, taker, mintA, taker.publicKey).then(r => r.address);
    takerAtaB = await getOrCreateAssociatedTokenAccount(provider.connection, taker, mintB, taker.publicKey).then(r => r.address);
    attackerAtaA = await getOrCreateAssociatedTokenAccount(provider.connection, attacker, mintA, attacker.publicKey).then(r => r.address);

    // Mint tokens
    await mintTo(provider.connection, maker, mintA, makerAtaA, maker.publicKey, 10000);
    await mintTo(provider.connection, taker, mintB, takerAtaB, taker.publicKey, 10000);
    await mintTo(provider.connection, maker, mintA, attackerAtaA, maker.publicKey, 10000);
  });

  it("Fuzzes invalid inputs and state access", async () => {
    // Run 30 randomized fuzz iterations
    for (let i = 0; i < 30; i++) {
      const randSeed = new anchor.BN(Math.floor(Math.random() * 10000000));
      const randAmount = new anchor.BN(Math.floor(Math.random() * 5000) + 1);
      const randReceive = new anchor.BN(Math.floor(Math.random() * 5000) + 1);

      // Determine randomized action
      const action = Math.floor(Math.random() * 3); // 0 = Corrupted Make, 1 = Invalid Refund, 2 = Unauthorized Take

      if (action === 0) {
        // Attempt to make with mismatched token program or zero amounts if testing constraints
        const badEscrowPda = PublicKey.findProgramAddressSync(
          [Buffer.from("escrow"), maker.publicKey.toBuffer(), randSeed.toArrayLike(Buffer, "le", 8)],
          program.programId
        )[0];
        
        const badVaultAta = await getAssociatedTokenAddress(mintA, badEscrowPda, true);

        // Run Make with randomized signers and expect validation to gate keep
        try {
          await program.methods
            .make(randSeed, randAmount, randReceive)
            .accounts({
              maker: attacker.publicKey, // Unauthorized maker trying to build escrow for maker seed
              mintA: mintA,
              mintB: mintB,
              makerAtaA: attackerAtaA,
              escrow: badEscrowPda,
              vault: badVaultAta,
              associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
              tokenProgram: TOKEN_PROGRAM_ID,
              systemProgram: SystemProgram.programId,
            })
            .signers([attacker])
            .rpc();
          assert.fail("Maker seeds constraint should prevent fake maker");
        } catch (err: any) {
          // Verify it was correctly blocked by seed constraint
          assert.include(err.message, "ConstraintSeeds");
        }
      } else if (action === 1) {
        // Attempt to refund non-existent escrow PDA
        const badEscrowPda = PublicKey.findProgramAddressSync(
          [Buffer.from("escrow"), maker.publicKey.toBuffer(), randSeed.toArrayLike(Buffer, "le", 8)],
          program.programId
        )[0];
        const badVaultAta = await getAssociatedTokenAddress(mintA, badEscrowPda, true);

        try {
          await program.methods
            .refund(randSeed)
            .accounts({
              maker: maker.publicKey,
              mintA: mintA,
              mintB: mintB,
              makerAtaA: makerAtaA,
              escrow: badEscrowPda,
              vault: badVaultAta,
              associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
              tokenProgram: TOKEN_PROGRAM_ID,
              systemProgram: SystemProgram.programId,
            })
            .signers([maker])
            .rpc();
          assert.fail("Should fail to refund non-existent escrow");
        } catch (err: any) {
          assert.include(err.message, "AccountNotInitialized");
        }
      } else {
        // Attempt unauthorized take (attacker trying to take an active escrow but signing instead of taker)
        // First initialize a valid escrow
        const validSeed = new anchor.BN(Math.floor(Math.random() * 100000) + 900000);
        const [validEscrow] = PublicKey.findProgramAddressSync(
          [Buffer.from("escrow"), maker.publicKey.toBuffer(), validSeed.toArrayLike(Buffer, "le", 8)],
          program.programId
        );
        const validVault = await getAssociatedTokenAddress(mintA, validEscrow, true);

        await program.methods
          .make(validSeed, randAmount, randReceive)
          .accounts({
            maker: maker.publicKey,
            mintA: mintA,
            mintB: mintB,
            makerAtaA: makerAtaA,
            escrow: validEscrow,
            vault: validVault,
            associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
            tokenProgram: TOKEN_PROGRAM_ID,
            systemProgram: SystemProgram.programId,
          })
          .signers([maker])
          .rpc();

        // Attacker attempts to take
        try {
          await program.methods
            .take(validSeed)
            .accounts({
              taker: attacker.publicKey,
              maker: maker.publicKey,
              mintA: mintA,
              mintB: mintB,
              takerAtaA: attackerAtaA, // attacker's ATA
              takerAtaB: attackerAtaA, // invalid token B mint
              makerAtaB: makerAtaB,
              escrow: validEscrow,
              vault: validVault,
              associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
              tokenProgram: TOKEN_PROGRAM_ID,
              systemProgram: SystemProgram.programId,
            })
            .signers([attacker])
            .rpc();
          assert.fail("Should prevent unauthorized swap with invalid mints");
        } catch (err: any) {
          // Should be blocked by constraints
          assert.ok(err.message.includes("Constraint") || err.message.includes("InvalidMintB") || err.message.includes("InvalidMintA"));
        }

        // Clean up: refund the escrow so it doesn't leak state
        await program.methods
          .refund(validSeed)
          .accounts({
            maker: maker.publicKey,
            mintA: mintA,
            mintB: mintB,
            makerAtaA: makerAtaA,
            escrow: validEscrow,
            vault: validVault,
            associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
            tokenProgram: TOKEN_PROGRAM_ID,
            systemProgram: SystemProgram.programId,
          })
          .signers([maker])
          .rpc();
      }
    }
  });
});
