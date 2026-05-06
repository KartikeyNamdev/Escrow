use anchor_lang::prelude::*;

pub mod state;
pub mod instructions;
pub mod errors;

pub use state::*;
pub use instructions::*;

declare_id!("BtVBZvuq5mERNnyhpy2MoTJQGL7rjaGE8ar6wasKEMC4");

#[program]
pub mod escrow {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        msg!("Greetings from: {:?}", ctx.program_id);
        Ok(())
    }
    pub fn make(ctx : Context<Make>, seed : u64, recieve : u64, amount: u64) -> Result<()>{
        // Make handler does that it creates an escrow account, next it transfers the maker's token's to the new ATA of 
        // escrow + seeds + bump = Vault ATA which actually holds the tokens. we transfer all of them.
        make::handler(ctx, seed, recieve, amount)
    }
    pub fn take(ctx : Context<Take>) -> Result<()>{
        take::handler(ctx)
    }
}

#[derive(Accounts)]
pub struct Initialize {}
