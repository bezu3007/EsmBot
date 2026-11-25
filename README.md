# ESM Telegram Discussion Bot

Independent Node.js + TypeScript service integrating Telegram Forum Topics into the Escalation Management System (ESM).

## Phase 1 Setup & Testing

1. Copy `.env.example` to `.env` and set your bot token (from `@BotFather`) and test Telegram IDs:

   ```bash
   cp .env.example .env
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Run in development mode:

   ```bash
   npm run dev
   ```

4. Open Telegram, find your bot, and test:
   - `/start` — registers your Telegram ID and checks employee mapping
   - `/me` — displays your Telegram ID, employee info, role, and registration status
   - `/help` — shows how ESM case discussions work
