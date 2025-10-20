import net.dv8tion.jda.api.EmbedBuilder;
import net.dv8tion.jda.api.entities.User;
import net.dv8tion.jda.api.events.interaction.component.ButtonInteractionEvent;
import net.dv8tion.jda.api.events.interaction.component.SelectMenuInteractionEvent;
import net.dv8tion.jda.api.events.interaction.command.SlashCommandInteractionEvent;
import net.dv8tion.jda.api.hooks.ListenerAdapter;
import net.dv8tion.jda.api.interactions.components.buttons.Button;
import net.dv8tion.jda.api.interactions.components.selections.SelectMenu;
import net.dv8tion.jda.api.interactions.components.selections.SelectOption;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

public class BookmarkPaginationListener extends ListenerAdapter {

    private static final int PAGE_SIZE = 25;

    // Example method to get all bookmarks for a user and optional keyword (stub your DB call here)
    private List<Bookmark> getBookmarksForUser(String userId, String keyword) {
        // TODO: Replace with actual DB query, filtered by user and keyword
        // Here we return 100 dummy bookmarks for demonstration
        List<Bookmark> all = new ArrayList<>();
        for (int i = 1; i <= 100; i++) {
            all.add(new Bookmark(
                userId,
                "msg" + i,
                "channelId",
                "guildId",
                "Bookmark content #" + i + (keyword == null || ("Bookmark content #" + i).contains(keyword) ? "" : " (filtered out)"),
                "https://discord.com/channels/guildId/channelId/msg" + i,
                LocalDateTime.now()
            ));
        }
        // Filter by keyword if given
        if (keyword != null && !keyword.isEmpty()) {
            all = all.stream()
                    .filter(b -> b.getContent().toLowerCase().contains(keyword.toLowerCase()))
                    .collect(Collectors.toList());
        }
        return all;
    }

    // Handle /bookmark search <keyword>
    @Override
    public void onSlashCommandInteraction(SlashCommandInteractionEvent event) {
        if (!event.getName().equals("bookmark")) return;

        String subcommand = event.getSubcommandName();
        if ("search".equals(subcommand)) {
            String keyword = event.getOption("keyword") == null ? "" : event.getOption("keyword").getAsString();
            String userId = event.getUser().getId();

            List<Bookmark> bookmarks = getBookmarksForUser(userId, keyword);

            if (bookmarks.isEmpty()) {
                event.reply("No bookmarks found matching your search.").setEphemeral(true).queue();
                return;
            }

            sendBookmarkPage(event, bookmarks, 0, userId);
        }
    }

    // Sends a page of bookmarks with select menu + pagination buttons
    private void sendBookmarkPage(SlashCommandInteractionEvent event, List<Bookmark> bookmarks, int page, String userId) {
        int start = page * PAGE_SIZE;
        int end = Math.min(start + PAGE_SIZE, bookmarks.size());
        List<Bookmark> pageBookmarks = bookmarks.subList(start, end);

        List<SelectOption> options = pageBookmarks.stream()
            .map(b -> SelectOption.of(
                    b.getContent().length() > 50 ? b.getContent().substring(0, 50) + "..." : b.getContent(),
                    b.getMessageId()
                )
            )
            .collect(Collectors.toList());

        String selectId = "bookmark_select:" + userId + ":" + page;

        SelectMenu menu = SelectMenu.create(selectId)
            .setPlaceholder("Select a bookmark")
            .addOptions(options)
            .build();

        // Buttons for pagination
        Button prev = Button.primary("bookmark_prev:" + userId + ":" + (page - 1), "Previous")
                .asDisabled(page == 0);
        Button next = Button.primary("bookmark_next:" + userId + ":" + (page + 1), "Next")
                .asDisabled(end >= bookmarks.size());

        event.reply("Bookmarks (Page " + (page + 1) + " of " + ((bookmarks.size() + PAGE_SIZE - 1) / PAGE_SIZE) + "):")
            .addActionRow(menu)
            .addActionRow(prev, next)
            .setEphemeral(true)
            .queue();

        // Store bookmarks in a cache if needed for next steps or reload from DB based on userId
        // (For brevity, not included here)
    }

    // Handle select menu interaction (user selects a bookmark)
    @Override
    public void onSelectMenuInteraction(SelectMenuInteractionEvent event) {
        if (!event.getComponentId().startsWith("bookmark_select:")) return;

        String[] parts = event.getComponentId().split(":");
        if (parts.length < 3) return;

        String userId = parts[1];
        if (!event.getUser().getId().equals(userId)) {
            event.reply("You cannot interact with someone else's bookmarks!").setEphemeral(true).queue();
            return;
        }

        String selectedMessageId = event.getSelectedOptions().get(0).getValue();

        // Fetch bookmark by userId and messageId from your DB or cache
        Bookmark bookmark = getBookmarkByUserAndId(userId, selectedMessageId);

        if (bookmark == null) {
            event.reply("Bookmark not found.").setEphemeral(true).queue();
            return;
        }

        EmbedBuilder embed = new EmbedBuilder()
            .setTitle("Your Bookmark")
            .setDescription(bookmark.getContent())
            .addField("Jump to message", "[Click here](" + bookmark.getJumpUrl() + ")", false)
            .setTimestamp(bookmark.getSavedAt());

        event.replyEmbeds(embed.build()).setEphemeral(true).queue();
    }

    // Handle pagination button clicks
    @Override
    public void onButtonInteraction(ButtonInteractionEvent event) {
        String id = event.getComponentId();
        if (!(id.startsWith("bookmark_prev:") || id.startsWith("bookmark_next:"))) return;

        String[] parts = id.split(":");
        if (parts.length < 3) return;

        String userId = parts[1];
        int newPage;
        try {
            newPage = Integer.parseInt(parts[2]);
        } catch (NumberFormatException e) {
            event.reply("Invalid page number.").setEphemeral(true).queue();
            return;
        }

        if (!event.getUser().getId().equals(userId)) {
            event.reply("You cannot interact with someone else's bookmarks!").setEphemeral(true).queue();
            return;
        }

        // Re-fetch bookmarks (or retrieve from cache)
        List<Bookmark> bookmarks = getBookmarksForUser(userId, "");

        int totalPages = (bookmarks.size() + PAGE_SIZE - 1) / PAGE_SIZE;
        if (newPage < 0 || newPage >= totalPages) {
            event.reply("No more pages.").setEphemeral(true).queue();
            return;
        }

        int start = newPage * PAGE_SIZE;
        int end = Math.min(start + PAGE_SIZE, bookmarks.size());
        List<Bookmark> pageBookmarks = bookmarks.subList(start, end);

        List<SelectOption> options = pageBookmarks.stream()
            .map(b -> SelectOption.of(
                    b.getContent().length() > 50 ? b.getContent().substring(0, 50) + "..." : b.getContent(),
                    b.getMessageId()
                )
            )
            .collect(Collectors.toList());

        String selectId = "bookmark_select:" + userId + ":" + newPage;

        SelectMenu menu = SelectMenu.create(selectId)
            .setPlaceholder("Select a bookmark")
            .addOptions(options)
            .build();

        Button prev = Button.primary("bookmark_prev:" + userId + ":" + (newPage - 1), "Previous")
                .asDisabled(newPage == 0);
        Button next = Button.primary("bookmark_next:" + userId + ":" + (newPage + 1), "Next")
                .asDisabled(end >= bookmarks.size());

        event.editMessageComponents()
            .setActionRows(
                net.dv8tion.jda.api.interactions.components.ActionRow.of(menu),
                net.dv8tion.jda.api.interactions.components.ActionRow.of(prev, next)
            )
            .queue();

        event.deferEdit().queue(); // Acknowledge interaction to avoid "This interaction failed" message
    }

    // Dummy method to get a bookmark by user and ID - replace with DB lookup
    private Bookmark getBookmarkByUserAndId(String userId, String messageId) {
        // In real implementation, query the DB for this bookmark
        return new Bookmark(
            userId,
            messageId,
            "channelId",
            "guildId",
            "Example bookmarked content for " + messageId,
            "https://discord.com/channels/guildId/channelId/" + messageId,
            LocalDateTime.now()
        );
    }

    // Bookmark class definition for example
    public static class Bookmark {
        private final String userId;
        private final String messageId;
        private final String channelId;
        private final String guildId;
        private final String content;
        private final String jumpUrl;
        private final LocalDateTime savedAt;

        public Bookmark(String userId, String messageId, String channelId, String guildId,
                        String content, String jumpUrl, LocalDateTime savedAt) {
            this.userId = userId;
            this.messageId = messageId;
            this.channelId = channelId;
            this.guildId = guildId;
            this.content = content;
            this.jumpUrl = jumpUrl;
            this.savedAt = savedAt;
        }

        public String getUserId() { return userId; }
        public String getMessageId() { return messageId; }
        public String getChannelId() { return channelId; }
        public String getGuildId() { return guildId; }
        public String getContent() { return content; }
        public String getJumpUrl() { return jumpUrl; }
        public LocalDateTime getSavedAt() { return savedAt; }
    }
}
