-- A group's choice for the bubble by the chat button: 'own' (each account keeps its own), 'chat'
-- (Chat messages) or 'off'. Null = saved before the choice existed (read as before, see shared/popupBubble.ts).
ALTER TABLE "account_group_extra_settings" ADD COLUMN IF NOT EXISTS "bubble_style" text;
