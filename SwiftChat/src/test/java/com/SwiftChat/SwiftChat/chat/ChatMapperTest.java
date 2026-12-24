package com.SwiftChat.SwiftChat.chat;

import com.SwiftChat.SwiftChat.user.User;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ChatMapperTest {

    private final ChatMapper chatMapper = new ChatMapper();

    private User user(String id, boolean online) {
        User user = new User();
        user.setId(id);
        user.setLastSeen(online ? LocalDateTime.now() : LocalDateTime.now().minusDays(1));
        return user;
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void bothParticipantsSeeTheOtherPersonsOnlineStatus(boolean starterOnline) {
        Chat chat = new Chat();
        chat.setSender(user("starter", starterOnline));
        chat.setRecipient(user("other", !starterOnline));
        chat.setMessages(List.of());

        assertThat(chatMapper.toChatResponse(chat, "starter", null).isRecipientOnline()).isEqualTo(!starterOnline);
        assertThat(chatMapper.toChatResponse(chat, "other", null).isRecipientOnline()).isEqualTo(starterOnline);
    }
}
