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

## Phase 2: Telegram Group Integration

1. Manually create the developer Telegram supergroup and enable **Topics** (Forum Topics) in Group Settings.
2. Add the bot to the group and promote it to **Administrator** with at least:
   - **Manage Topics**
   - **Invite Users via Link**
3. Set `DEVELOPER_GROUP_ID` in `esm-telegram-bot/.env` (supergroup IDs typically start with `-100`).
4. Verify group configuration, forum mode, and bot admin permissions:

   ```bash
   npm run verify:group
   ```

5. Create a test Forum Topic and send a test message inside it:

   ```bash
   npm run test:topic
   ```

## Phase 3: Open Discussion HTTP API

1. Set `API_KEY` in `esm-telegram-bot/.env` (any strong random secret string).
2. Start the bot + HTTP API service:

   ```bash
   npm run dev
   ```

3. In a second terminal inside `esm-telegram-bot`, run the Phase 3 mock case test (verifies `GET /api/health`, `POST /api/discussions/open`, topic creation, HTML case message posting, and duplicate prevention):

   ```bash
   npm run test:open-discussion
   ```


