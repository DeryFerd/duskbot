import { useState } from "react";

import { botConversations, CONVERSATION_SEARCH_FROM, filterConversations, setMainConversation } from "@/lib/bot-conversations";
import { t } from "@/lib/i18n";
import { usePhoneLayout } from "@/lib/use-media-query";
import { useStore, type Bot } from "@/state/store";
import { openBotThread } from "@/state/thread-navigation";
import { confirmConversationDelete, ConversationRows } from "../ConversationRows";
import { Card, LabelAction } from "./rows";

const SHOWN = 5;

/** The bot's conversations in its panel, once it has more than one: the same rows as the header switcher. A bot with one
 * conversation shows nothing here. */
export function ConversationsCard({ bot }: { bot: Bot }) {
  const { dispatch } = useStore();
  const phone = usePhoneLayout();
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const conversations = botConversations(bot);
  const open = (threadId: string) => {
    if (threadId !== bot.threadId) openBotThread(dispatch, bot, threadId);
    if (phone) dispatch({ type: "toggleSettings", open: false });
  };
  if (conversations.length < 2) return null;
  const searchable = conversations.length >= CONVERSATION_SEARCH_FROM;
  const needle = searchable ? query.trim() : "";
  const hidden = needle ? 0 : Math.max(0, conversations.length - SHOWN);
  const listed = needle ? filterConversations(conversations, needle)
    : expanded || !hidden ? conversations : conversations.filter((entry, index) => index < SHOWN || entry.current);
  const more = conversations.length - listed.length;
  return (
    <Card
      label={t("botPanel.conversations.title")}
      anchor="conversations-list"
      action={hidden > 0 ? (
        <LabelAction data-panel-action="conversations-more" onClick={() => setExpanded((value) => !value)}>
          {expanded ? t("botPanel.conversations.showFewer") : t("botPanel.conversations.showMore", { count: more || hidden })}
        </LabelAction>
      ) : undefined}
    >
      {searchable && (
        <input
          type="search"
          data-conversations-query=""
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && needle && listed.length === 1) { event.preventDefault(); open(listed[0]!.threadId); return; }
            if (event.key !== "Escape" || !query) return;
            event.preventDefault();
            event.stopPropagation();
            setQuery("");
          }}
          placeholder={t("botPanel.conversations.search")}
          aria-label={t("botPanel.conversations.searchPlaceholder", { name: bot.name })}
          className="mb-1.5 h-8 w-full shrink-0 appearance-none rounded-[10px] bg-ink/[0.05] px-2 text-[13px] leading-[18px] text-ink placeholder:text-ink-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus touch:h-10 [&::-webkit-search-cancel-button]:appearance-none"
        />
      )}
      {needle && listed.length === 0 && <p className="px-2 py-2 text-[13px] text-ink-secondary">{t("botPanel.ui.taskNoMatch", { query: needle })}</p>}
      <div role="list" aria-label={t("botPanel.conversations.title")} className="flex flex-col gap-0.5">
        <ConversationRows
          kind="list"
          conversations={listed}
          onOpen={open}
          onSetMain={bot.yourAccess === "view" ? undefined : (threadId) => setMainConversation(dispatch, bot.id, threadId)}
          onRename={bot.yourAccess === "view" ? undefined : (threadId, title) => dispatch({ type: "renameTask", botId: bot.id, threadId, title })}
          onArchive={bot.yourAccess === "view" ? undefined : (threadId) => dispatch({ type: "updateTask", botId: bot.id, threadId, patch: { archivedAt: Date.now() } })}
          onDelete={bot.yourAccess === "view" ? undefined : (conversation) => void confirmConversationDelete(conversation).then((confirmed) => {
            if (confirmed) dispatch({ type: "deleteTask", botId: bot.id, threadId: conversation.threadId });
          })}
        />
      </div>
    </Card>
  );
}
