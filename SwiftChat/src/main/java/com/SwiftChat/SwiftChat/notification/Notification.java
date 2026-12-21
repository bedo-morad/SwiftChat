package com.SwiftChat.SwiftChat.notification;

import com.SwiftChat.SwiftChat.message.MessageType;
import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
@Builder
public class Notification {

    private String chatId;
    private Long messageId;
    private String content;
    private String senderId;
    private String recipientId;
    private String chatName;
    private MessageType messageType;
    private NotificationType type;
    private byte[] media;
    private LocalDateTime editedAt;
    private Long pinnedMessageId;
}
