package com.SwiftChat.SwiftChat.chat;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
@Builder
public class ChatResponse {

    private String id;
    private String name;
    private long unreadCount;
    private String lastMessage;
    private LocalDateTime lastMessageTime;
    private boolean isRecipientOnline;
    private String senderId;
    private String recipientId;
    @Schema(nullable = true)
    private LocalDateTime favoritedAt;
    @Schema(nullable = true)
    private Long pinnedMessageId;

}
