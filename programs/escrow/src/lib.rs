use anchor_lang::prelude::*;

pub mod state;
pub mod instructions;
pub mod errors;

pub use state::*;
pub use instructions::*;

declare_id!("Ekj9n7fhNNgGZJSSvMCFktYxk1xXp7oijsm3WJjduVvJ");

#[program]
pub mod escrow {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        msg!("Greetings from: {:?}", ctx.program_id);
        Ok(())
    }
    pub fn make(ctx : Context<Make>, seed : u64, amount: u64, recieve : u64) -> Result<()>{
        // Make handler does that it creates an escrow account, next it transfers the maker's token's to the new ATA of 
        // escrow + seeds + bump = Vault ATA which actually holds the tokens. we transfer all of them.
        make::handler(ctx, seed, amount, recieve)
    }
    pub fn take(ctx : Context<Take>, seed : u64) -> Result<()>{
        take::handler(ctx)
    }
    pub fn refund(ctx : Context<Refund>, seed : u64) -> Result<()>{
        refund::handler(ctx)
    }
}

#[derive(Accounts)]
pub struct Initialize {}
