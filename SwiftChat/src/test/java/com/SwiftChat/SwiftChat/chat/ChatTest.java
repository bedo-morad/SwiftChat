package com.SwiftChat.SwiftChat.chat;

import com.SwiftChat.SwiftChat.message.Message;
import com.SwiftChat.SwiftChat.message.MessageType;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ChatTest {

    private Chat chatWith(MessageType type) {
        Message message = new Message();
        message.setType(type);
        message.setContent("hello");
        Chat chat = new Chat();
        chat.setMessages(List.of(message));
        return chat;
    }

    @Test
    void audioLastMessagePreviewIsVoiceMessage() {
        assertThat(chatWith(MessageType.AUDIO).getLastMessage()).isEqualTo("Voice message");
    }

    @Test
    void imageAndVideoLastMessagePreviewIsAttachment() {
        assertThat(chatWith(MessageType.IMAGE).getLastMessage()).isEqualTo("Attachment");
        assertThat(chatWith(MessageType.VIDEO).getLastMessage()).isEqualTo("Attachment");
    }

    @Test
    void textLastMessagePreviewIsContent() {
        assertThat(chatWith(MessageType.TEXT).getLastMessage()).isEqualTo("hello");
    }

    @Test
    void emptyChatLastMessageIsNull() {
        Chat chat = new Chat();
        chat.setMessages(List.of());
        assertThat(chat.getLastMessage()).isNull();

        chat.setMessages(null);
        assertThat(chat.getLastMessage()).isNull();
    }
}
