package com.SwiftChat.SwiftChat.chat;

import com.SwiftChat.SwiftChat.user.User;
import com.SwiftChat.SwiftChat.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.security.core.Authentication;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ChatServiceTest {

    @Mock
    private ChatRepository chatRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private ChatMapper chatMapper;
    @Mock
    private ChatFavoriteRepository chatFavoriteRepository;

    @InjectMocks
    private ChatService chatService;

    private User userA;
    private User userB;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        userA = new User();
        userA.setId("user-a");
        userB = new User();
        userB.setId("user-b");
    }

    private Authentication authFor(String userId) {
        Authentication authentication = mock(Authentication.class);
        when(authentication.getName()).thenReturn(userId);
        return authentication;
    }

    @Test
    void createChatDerivesSenderFromAuthentication() {
        when(chatRepository.findChatBySenderIdAndRecipientId("user-a", "user-b")).thenReturn(Optional.empty());
        when(userRepository.findUserByPublicId("user-a")).thenReturn(Optional.of(userA));
        when(userRepository.findUserByPublicId("user-b")).thenReturn(Optional.of(userB));
        when(chatRepository.save(any(Chat.class))).thenAnswer(invocation -> {
            Chat chat = invocation.getArgument(0);
            chat.setId("chat-new");
            return chat;
        });

        String chatId = chatService.createChat(authFor("user-a"), "user-b");

        assertThat(chatId).isEqualTo("chat-new");
        ArgumentCaptor<Chat> captor = ArgumentCaptor.forClass(Chat.class);
        verify(chatRepository).save(captor.capture());
        assertThat(captor.getValue().getSender().getId()).isEqualTo("user-a");
        assertThat(captor.getValue().getRecipient().getId()).isEqualTo("user-b");
    }

    @Test
    void createChatReturnsExistingChatForPairWithoutSaving() {
        Chat existing = new Chat();
        existing.setId("chat-existing");
        existing.setSender(userA);
        existing.setRecipient(userB);
        when(chatRepository.findChatBySenderIdAndRecipientId("user-a", "user-b")).thenReturn(Optional.of(existing));

        String chatId = chatService.createChat(authFor("user-a"), "user-b");

        assertThat(chatId).isEqualTo("chat-existing");
        verify(chatRepository, never()).save(any(Chat.class));
    }

    @Test
    void chatResponseCarriesPinnedMessageIdWhenPinnedAndNullWhenNot() {
        ChatMapper realMapper = new ChatMapper();
        userA.setFirstName("A");
        userA.setLastName("One");
        userB.setFirstName("B");
        userB.setLastName("Two");
        Chat chat = new Chat();
        chat.setId("chat-1");
        chat.setSender(userA);
        chat.setRecipient(userB);
        chat.setMessages(java.util.List.of());

        ChatResponse unpinned = realMapper.toChatResponse(chat, "user-a", null);
        assertThat(unpinned.getPinnedMessageId()).isNull();

        com.SwiftChat.SwiftChat.message.Message pinned = new com.SwiftChat.SwiftChat.message.Message();
        pinned.setId(55L);
        chat.setPinnedMessage(pinned);
        ChatResponse pinnedResponse = realMapper.toChatResponse(chat, "user-a", null);
        assertThat(pinnedResponse.getPinnedMessageId()).isEqualTo(55L);
    }

    @Test
    void createChatAsRecipientReturnsExistingChatForPair() {
        // Pair lookup is direction-agnostic in the repository query; the
        // authenticated user is always the derived sender.
        Chat existing = new Chat();
        existing.setId("chat-existing");
        existing.setSender(userA);
        existing.setRecipient(userB);
        when(chatRepository.findChatBySenderIdAndRecipientId("user-b", "user-a")).thenReturn(Optional.of(existing));

        String chatId = chatService.createChat(authFor("user-b"), "user-a");

        assertThat(chatId).isEqualTo("chat-existing");
        verify(chatRepository, never()).save(any(Chat.class));
    }
}
