use anchor_lang::prelude::*;

#[derive(InitSpace)]
#[account(discriminator = 1)]
pub struct Escrow{
    pub seed: u64,
    pub bump : u8,
    pub maker: Pubkey,
    pub recieve : u64,
    pub mint_a : Pubkey,
    pub mint_b : Pubkey,
}