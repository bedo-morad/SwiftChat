package com.SwiftChat.SwiftChat.message;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

class MessageMapperTest {

    private static final byte[] BYTES = {10, 20, 30, 40};

    private final MessageMapper mapper = new MessageMapper();

    @TempDir
    private Path tempDir;

    private Message messageWith(MessageType type, Path mediaPath) {
        Message message = new Message();
        message.setId(1L);
        message.setType(type);
        message.setContent("hello");
        message.setSenderId("sender-1");
        message.setRecipientId("recipient-1");
        message.setMediaFilePath(mediaPath == null ? null : mediaPath.toString());
        return message;
    }

    @Test
    void audioMessagesHaveNullMedia() throws Exception {
        Path stored = tempDir.resolve("voice.webm");
        Files.write(stored, BYTES);

        MessageResponse response = mapper.toMessageResponse(messageWith(MessageType.AUDIO, stored));

        assertThat(response.getType()).isEqualTo(MessageType.AUDIO);
        assertThat(response.getMedia()).isNull();
    }

    @Test
    void imageMessagesKeepInlineMedia() throws Exception {
        Path stored = tempDir.resolve("photo.png");
        Files.write(stored, BYTES);

        MessageResponse response = mapper.toMessageResponse(messageWith(MessageType.IMAGE, stored));

        assertThat(response.getType()).isEqualTo(MessageType.IMAGE);
        assertThat(response.getMedia()).isEqualTo(BYTES);
    }

    @Test
    void editedAtIsMapped() {
        Message message = messageWith(MessageType.TEXT, null);
        java.time.LocalDateTime editedAt = java.time.LocalDateTime.of(2026, 1, 2, 11, 30);
        message.setEditedAt(editedAt);

        MessageResponse response = mapper.toMessageResponse(message);

        assertThat(response.getEditedAt()).isEqualTo(editedAt);
    }

    @Test
    void uneditedMessagesHaveNullEditedAt() {
        MessageResponse response = mapper.toMessageResponse(messageWith(MessageType.TEXT, null));

        assertThat(response.getEditedAt()).isNull();
    }

    @Test
    void textMessagesWithoutPathKeepEmptyMedia() {
        MessageResponse response = mapper.toMessageResponse(messageWith(MessageType.TEXT, null));

        assertThat(response.getMedia()).isEmpty();
    }
}
