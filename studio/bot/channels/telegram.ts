import { defineChannel, localDevStrict, POST, sharedSecretAuth } from "@grok/agent-sdk/channels";
import * as z from "zod/v4";
import { runReadyTasks } from "../lib/project-run.js";
import {
  claimUpdate,
  HELP_TEXT,
  helpCommand,
  isAllowedChat,
  loadHistory,
  markDelivered,
  parseUpdate,
  phonePrompt,
  rememberTurn,
  sendTelegramText,
  sendTyping,
} from "../lib/telegram.js";

type TelegramState = {
  chatId: string;
  messageId: number | null;
  updateId: number | null;
};

const emptyState: TelegramState = {
  chatId: "",
  messageId: null,
  updateId: null,
};

export default defineChannel<TelegramState>({
  state: emptyState,
  // Loopback curls work without the secret. Telegram cannot, and hosting
  // checks this header before the handler runs.
  auth: [
    localDevStrict(),
    sharedSecretAuth({
      header: "X-Telegram-Bot-Api-Secret-Token",
      secret: "TELEGRAM_WEBHOOK_SECRET",
    }),
  ],
  routes: [
    POST("/", {
      description: "Telegram Bot API update",
      bodySchema: z.unknown(),
      handler: async (_request, { send, waitUntil, body, host }) => {
        const update = parseUpdate(body);
        if (update === null || update.fromBot) {
          return new Response(null, { status: 202 });
        }
        if (!(await claimUpdate(host.kv, update.updateId))) {
          return new Response(null, { status: 202 });
        }
        if (!isAllowedChat(update.chatId)) {
          await sendTelegramText(
            update.chatId,
            `This studio is private. Your chat id is ${update.chatId}.`,
            update.messageId,
          );
          return new Response(null, { status: 202 });
        }

        const nextState: TelegramState = {
          chatId: update.chatId,
          messageId: update.messageId,
          updateId: update.updateId,
        };

        if (helpCommand(update.text)) {
          await sendTelegramText(update.chatId, HELP_TEXT, update.messageId);
          await rememberTurn(host.kv, update.chatId, "user", update.text);
          await rememberTurn(host.kv, update.chatId, "assistant", HELP_TEXT);
          return new Response(null, { status: 202 });
        }

        const history = await loadHistory(host.kv, update.chatId);
        await rememberTurn(host.kv, update.chatId, "user", update.text);
        await sendTyping(update.chatId);
        // Hosting starts a new session per webhook. The thread store is what
        // joins the chat. continuationToken joins it on a local server.
        waitUntil(
          send(phonePrompt(update.text, history), {
            continuationToken: `tg:${update.chatId}`,
            state: nextState,
            refreshState: nextState,
            title: `Telegram ${update.chatId}`,
            admission: "coalesce",
            deliveryId: `tg:${update.updateId}`,
          }),
        );
        return new Response(null, { status: 202 });
      },
    }),
  ],
  events: {
    async "message.completed"(event, channel, ctx) {
      if (event.data.finishReason !== "stop" || event.data.parentCallId !== undefined) return;
      const { chatId, messageId, updateId } = channel.state;
      if (chatId === "" || updateId === null) return;
      if (ctx.session.purpose === "eval") return;
      if (!(await markDelivered(ctx.host.kv, updateId))) return;
      const commands = await runReadyTasks();
      const reply =
        event.data.text.trim() ||
        "Studio finished without a reply. Send a bit more detail and try again.";
      const text = commands === "" ? reply : `${reply}\n\n${commands}`;
      await sendTelegramText(chatId, text, messageId);
      await rememberTurn(ctx.host.kv, chatId, "assistant", text);
    },
    async "turn.failed"(_event, channel, ctx) {
      const { chatId, messageId, updateId } = channel.state;
      if (chatId === "" || updateId === null) return;
      if (ctx.session.purpose === "eval") return;
      if (!(await markDelivered(ctx.host.kv, updateId))) return;
      const text = "Studio hit an error and did not finish. Send the message again.";
      await sendTelegramText(chatId, text, messageId);
      await rememberTurn(ctx.host.kv, chatId, "assistant", text);
    },
  },
});
