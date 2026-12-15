package com.SwiftChat.SwiftChat.chat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

class ChatResponseSerializationTest {

    @Test
    void idSerializesAsLowercaseId() {
        ChatResponse response = ChatResponse.builder()
                .id("chat-1")
                .name("Ada")
                .build();

        String json = JsonMapper.builder().build().writeValueAsString(response);

        assertThat(json).contains("\"id\":\"chat-1\"");
        assertThat(json).doesNotContain("\"Id\"");
    }
}
