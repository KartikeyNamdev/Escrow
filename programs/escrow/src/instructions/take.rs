use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken, token::{CloseAccount, close_account}, token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked}
};

use crate::state::Escrow;
use crate::errors::EscrowError;

#[derive(Accounts)]
#[instruction(seed : u64)]
pub struct Take<'info>{
    #[account(mut)]
    pub taker : Signer<'info>,
    // Because it was system account who has created the escrow account 
    #[account(mut)]
    pub maker: SystemAccount<'info>,

     // Escrow account storing only data
    #[account(
        mut,
        seeds = [b"escrow", maker.key().as_ref(), seed.to_le_bytes().as_ref()],
        bump,
        has_one = maker @ EscrowError::InvalidMaker,
        has_one = mint_a @ EscrowError::InvalidMintA,
        has_one = mint_b @ EscrowError::InvalidMintB,
        close = maker,
    )]
    pub escrow: Box<Account<'info, Escrow>>,

    // Token Accounts
    pub mint_a : Box<InterfaceAccount<'info, Mint>>,
    pub mint_b : Box<InterfaceAccount<'info, Mint>>,

    // Vault
    #[account(
        mut,
        associated_token::mint = mint_a,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault : Box<InterfaceAccount<'info, TokenAccount>>,

    // Taker's Token A ATA
    #[account(
        init_if_needed,
        payer = taker,
        associated_token::mint = mint_a,
        associated_token::authority = taker,
        associated_token::token_program = token_program
    )]
    pub taker_ata_a : Box<InterfaceAccount<'info, TokenAccount>>,

    // Taker's Token B
    #[account( 
        mut,
        associated_token::mint = mint_b,
        associated_token::authority = taker,
        associated_token::token_program = token_program
    )]
    pub taker_ata_b : Box<InterfaceAccount<'info, TokenAccount>>,

    // Maker's ATA of Token B
    #[account(
        init_if_needed,
        payer = taker,
        associated_token::mint = mint_b,
        associated_token::authority = maker,
        associated_token::token_program = token_program
    )]
    pub maker_ata_b : Box<InterfaceAccount<'info, TokenAccount>>,

    // Anchor Programs
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,


}

impl<'info> Take<'info>{
    
    pub fn send_token_b_to_maker(&mut self)-> Result<()>{
        // 1. Prepare the CPI Accounts
        let transfer_accounts = TransferChecked{
                from : self.taker_ata_b.to_account_info(),
                to : self.maker_ata_b.to_account_info(),
                authority : self.taker.to_account_info(), // Fix: The taker is paying, so they are the authority!
                mint : self.mint_b.to_account_info(),
            };

        // 2. Create CPI Context
        let cpi_ctx = CpiContext::new(
            self.token_program.to_account_info(),
            transfer_accounts,
        );

        // 3. Execute the CPI
        // Add `?` to handle the Result!
        token_interface::transfer_checked(cpi_ctx, self.escrow.recieve, self.mint_b.decimals)?;
        Ok(())
    }

    pub fn withdraw_and_close_escrow(&mut self)-> Result<()>{

        // 1. Create a Vec of seeds for the PDA
        let signer_seeds: [&[&[u8]]; 1] = [&[
            b"escrow",
            self.maker.to_account_info().key.as_ref(),
            &self.escrow.seed.to_le_bytes()[..],
            &[self.escrow.bump],
        ]];

        // 2. Define the accounts for CPI to 
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                self.token_program.to_account_info(),
                TransferChecked {
                    from: self.vault.to_account_info(),
                    to: self.taker_ata_a.to_account_info(),
                    mint: self.mint_a.to_account_info(),
                    authority: self.escrow.to_account_info(),
                },
                &signer_seeds,
            ),
            self.vault.amount,
            self.mint_a.decimals,
        )?;

        // 3. CLose account
        close_account(
            CpiContext::new_with_signer(
                self.token_program.to_account_info(),
                CloseAccount{
                 account : self.vault.to_account_info(),
                 destination : self.escrow.to_account_info(),
                 authority : self.escrow.to_account_info(),
            }, 
            &signer_seeds
        )
    )?;
        Ok(())
    }


}

pub fn handler(ctx : Context<Take>) -> Result<()>{
    // Add `?` to handle these Results as well!
    ctx.accounts.send_token_b_to_maker()?;
    ctx.accounts.withdraw_and_close_escrow()?;

    Ok(())
}