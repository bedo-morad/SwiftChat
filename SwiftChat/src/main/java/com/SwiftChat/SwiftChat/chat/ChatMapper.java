package com.SwiftChat.SwiftChat.chat;

import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

@Service
public class ChatMapper {
    public ChatResponse toChatResponse(Chat chat, String senderId, LocalDateTime favoritedAt) {
        return ChatResponse.builder()
                .id(chat.getId())
                .name(chat.getChatName(senderId))
                .unreadCount(chat.getUnreadMessagesCount(senderId))
                .lastMessage(chat.getLastMessage())
                .lastMessageTime(chat.getLastMessageTime())
                .isRecipientOnline(chat.isOtherParticipantOnline(senderId))
                .senderId(chat.getSender().getId())
                .recipientId(chat.getRecipient().getId())
                .favoritedAt(favoritedAt)
                .pinnedMessageId(chat.getPinnedMessage() != null ? chat.getPinnedMessage().getId() : null)
                .build();
    }
}
