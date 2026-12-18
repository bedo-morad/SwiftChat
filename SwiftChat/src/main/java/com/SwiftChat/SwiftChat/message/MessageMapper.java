package com.SwiftChat.SwiftChat.message;

import com.SwiftChat.SwiftChat.file.FileUtils;
import org.springframework.stereotype.Service;

@Service
public class MessageMapper {
    public MessageResponse toMessageResponse(Message message) {
        return MessageResponse.builder()
                .id(message.getId())
                .content(message.getContent())
                .type(message.getType())
                .senderId(message.getSenderId())
                .recipientId(message.getRecipientId())
                .state(message.getState())
                .createdAt(message.getCreatedDate())
                .editedAt(message.getEditedAt())
                .media(message.getType() == MessageType.AUDIO
                        ? null
                        : FileUtils.readFileFromLocation(message.getMediaFilePath()))
                .build();
    }
}
