use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken, token::{CloseAccount, close_account}, token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked}
};

use crate::state::Escrow;
use crate::errors::EscrowError;

#[derive(Accounts)]
#[instruction(seed : u64)]
pub struct Refund<'info>{
    // 1. Maker
    #[account(
        mut
    )]
    pub maker : Signer<'info>,

    // 2. Mint 
    pub mint_a : Box<InterfaceAccount<'info, Mint>>,
    pub mint_b : Box<InterfaceAccount<'info, Mint>>,

    // 3. Escrow Account
    #[account(
        mut,
        seeds = [
            b"escrow",
            maker.key().as_ref(),
            seed.to_le_bytes().as_ref(),
        ],
        bump,
        has_one = maker @ EscrowError::InvalidMaker,
        has_one = mint_a @ EscrowError::InvalidMintA,
        close = maker,
    )]
    pub escrow : Box<Account<'info, Escrow>>,

    // 4. Maker's ATA of Token A
    #[account(
        mut,
        associated_token::mint = mint_a,
        associated_token::authority = maker,
        associated_token::token_program = token_program
    )]
    pub maker_ata_a : Box<InterfaceAccount<'info, TokenAccount>>,

    // 5. Vault
    #[account(
        mut,
        associated_token::mint = mint_a,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault : Box<InterfaceAccount<'info, TokenAccount>>,

    // 6. Anchor Programs
    pub associated_token_program : Program<'info, AssociatedToken>,
    pub token_program : Interface<'info, TokenInterface>,
    pub system_program : Program<'info, System>
}

impl <'info>Refund <'info>{
    pub fn withdraw_and_close_escrow(&mut self)-> Result<()>{
        // 1. Create a Vec of seeds for the PDA
        let signer_seeds: [&[&[u8]]; 1] = [&[
            b"escrow",
            self.maker.to_account_info().key.as_ref(),
            &self.escrow.seed.to_le_bytes()[..],
            &[self.escrow.bump],
        ]];

        // 2. Define the accounts for CPI 
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                self.token_program.to_account_info(),
                TransferChecked { 
                    from : self.vault.to_account_info(),
                    to : self.maker_ata_a.to_account_info(),
                    authority : self.escrow.to_account_info(),
                    mint : self.mint_a.to_account_info(),
                },
                &signer_seeds,
            ),
            self.vault.amount,
            self.mint_a.decimals,
        )?;
        
        // 3. Close Vault ATA Account
        close_account(
            CpiContext::new_with_signer(
                self.token_program.to_account_info(), 
                CloseAccount { 
                    account: self.vault.to_account_info(),
                    destination: self.maker.to_account_info(),
                    authority: self.escrow.to_account_info()
                },
                &signer_seeds
            )
        )?;
        
        Ok(())
    }
}

pub fn handler(ctx : Context<Refund>) -> Result<()> {
        ctx.accounts.withdraw_and_close_escrow()?;
    Ok(())
}