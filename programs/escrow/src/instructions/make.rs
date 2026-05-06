use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked},
};

use crate::state::Escrow;


#[derive(Accounts)]
#[instruction(seed: u64)]
pub struct Make<'info> {    
     #[account(mut)]
     pub maker : Signer<'info>,

     // Escrow account storing only data
     #[account(
        init,
        payer = maker,
        space = 8 + Escrow::INIT_SPACE, // Don't forget the 8 byte discriminator!
        seeds = [b"escrow", maker.key().as_ref(), seed.to_le_bytes().as_ref()],
        bump
     )]
     pub escrow : Account<'info, Escrow>,
     
     //Token accounts
    #[account(
      mint::token_program=token_program,
    )]
    pub mint_a: InterfaceAccount<'info, Mint>,
    #[account(
        mint::token_program=token_program,
    )]
    pub mint_b : InterfaceAccount<'info, Mint>,
     
     // Maker's Token Account A
     #[account(
        init,
        payer = maker,
        associated_token::mint = mint_a,
        associated_token::authority = maker,
        associated_token::token_program = token_program
     )]
     pub maker_ata_a : InterfaceAccount<'info, TokenAccount>,

     // Escrow's Vault Account which actual holds tokens on behalf of Program
     #[account(
        init,
        payer = maker,
        associated_token::mint = mint_a,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
     )]
     pub vault : InterfaceAccount<'info, TokenAccount>,

     //Anchor Programs
     pub associated_token_program : Program<'info, AssociatedToken>,
     pub token_program : Interface<'info, TokenInterface>,
     pub system_program : Program<'info, System>,
}


pub fn deposit_tokens(ctx: &Context<Make>, amount: u64) -> Result<()> {
    msg!("Transferring tokens to escrow vault using program: {:?}", ctx.accounts.token_program.key());

    // 1. Prepare the CPI Accounts
    // We bundle the required accounts into the TransferChecked struct. 
    // We must call `.to_account_info()` because Cross-Program Invocations (CPIs) 
    // only accept raw account data, not Anchor's typed wrappers.
    let transfer_accounts = TransferChecked {
        from: ctx.accounts.maker_ata_a.to_account_info(),
        mint: ctx.accounts.mint_a.to_account_info(),
        to: ctx.accounts.vault.to_account_info(),
        authority: ctx.accounts.maker.to_account_info(),
    };

    // 2. Create the CPI Context
    // We combine the accounts we just prepared with the specific program we want to call 
    // (the token_program). This proves to Solana that we have permission to route this transaction.
    let cpi_ctx = CpiContext::new(
        ctx.accounts.token_program.to_account_info(),
        transfer_accounts,
    );

    // 3. Execute the CPI (Cross-Program Invocation)
    // We actually tell the Token Program to do the transfer. 
    // We use `transfer_checked` instead of a regular `transfer` because it adds a security layer: 
    // it double-checks that the decimals match the mint, preventing exploits.
    token_interface::transfer_checked(
        cpi_ctx,
        amount,
        ctx.accounts.mint_a.decimals,
    )?;

    Ok(())
}

pub fn handler(ctx : Context<Make>, seed : u64, amount : u64, recieve : u64) -> Result<()>{
    let escrow = &mut ctx.accounts.escrow;

    // 1. Create an Escrow account, now store values and data in it using set_inner
    escrow.set_inner(Escrow{
        seed,
        bump : ctx.bumps.escrow,
        maker : ctx.accounts.maker.key(),
        recieve,
        mint_a : ctx.accounts.mint_a.key(),
        mint_b : ctx.accounts.mint_b.key(),
    });
    
    // 2. Pass a reference to ctx instead of ctx.prio
    deposit_tokens(&ctx, amount)?;

    Ok(())
}