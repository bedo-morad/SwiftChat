package com.SwiftChat.SwiftChat.message;

import com.SwiftChat.SwiftChat.chat.Chat;
import com.SwiftChat.SwiftChat.chat.ChatRepository;
import com.SwiftChat.SwiftChat.file.FileService;
import com.SwiftChat.SwiftChat.notification.Notification;
import com.SwiftChat.SwiftChat.notification.NotificationService;
import com.SwiftChat.SwiftChat.notification.NotificationType;
import com.SwiftChat.SwiftChat.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MessageServiceTest {

    @Mock
    private MessageRepository messageRepository;
    @Mock
    private ChatRepository chatRepository;
    @Mock
    private FileService fileService;
    @Mock
    private NotificationService notificationService;
    @Mock
    private Authentication authentication;

    private MessageService messageService;

    @BeforeEach
    void setUp() {
        messageService = new MessageService(messageRepository, chatRepository, new MessageMapper(), fileService, notificationService);
    }

    private User user(String id, String firstName) {
        User user = new User();
        user.setId(id);
        user.setFirstName(firstName);
        user.setLastName("Test");
        return user;
    }

    private Chat chat() {
        Chat chat = new Chat();
        chat.setId("chat-1");
        chat.setSender(user("sender-1", "Ada"));
        chat.setRecipient(user("recipient-1", "Alan"));
        return chat;
    }

    private Message message(Long id, MessageType type, String mediaFilePath) {
        Message message = new Message();
        message.setId(id);
        message.setChat(chat());
        message.setSenderId("sender-1");
        message.setRecipientId("recipient-1");
        message.setType(type);
        message.setState(MessageState.SEEN);
        message.setContent("hello");
        message.setMediaFilePath(mediaFilePath);
        return message;
    }

    @Test
    void saveMessageReturnsCreatedMessageWithIdAndNotifiesWithMessageId() {
        when(chatRepository.findById("chat-1")).thenReturn(Optional.of(chat()));
        when(messageRepository.save(any(Message.class))).thenAnswer(invocation -> {
            Message message = invocation.getArgument(0);
            message.setId(42L);
            return message;
        });
        MessageRequest request = MessageRequest.builder()
                .chatId("chat-1").senderId("sender-1").recipientId("recipient-1")
                .content("hello").messageType(MessageType.TEXT).build();

        MessageResponse response = messageService.saveMessage(request);

        assertThat(response.getId()).isEqualTo(42L);
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        assertThat(captor.getValue().getType()).isEqualTo(NotificationType.MESSAGE);
        assertThat(captor.getValue().getMessageId()).isEqualTo(42L);
    }

    @Test
    void uploadMessageMediaReturnsCreatedMessageWithIdAndNotifiesWithMessageId() {
        when(chatRepository.findById("chat-1")).thenReturn(Optional.of(chat()));
        when(authentication.getName()).thenReturn("sender-1");
        when(fileService.saveFile(any(), eq("sender-1"))).thenReturn("/tmp/image.jpg");
        when(messageRepository.save(any(Message.class))).thenAnswer(invocation -> {
            Message message = invocation.getArgument(0);
            message.setId(43L);
            return message;
        });

        MessageResponse response = messageService.uploadMessageMedia(
                "chat-1", new MockMultipartFile("file", "image.jpg", "image/jpeg", new byte[]{1}), authentication);

        assertThat(response.getId()).isEqualTo(43L);
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        assertThat(captor.getValue().getType()).isEqualTo(NotificationType.IMAGE);
        assertThat(captor.getValue().getMessageId()).isEqualTo(43L);
    }

    @Test
    void senderDeletesOwnTextMessageAndBothSidesAreNotified() {
        Message message = message(7L, MessageType.TEXT, null);
        when(messageRepository.findById(7L)).thenReturn(Optional.of(message));
        when(authentication.getName()).thenReturn("sender-1");

        messageService.deleteMessage(7L, authentication);

        verify(messageRepository).delete(message);
        verify(fileService, never()).deleteFile(anyString());
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        verify(notificationService).sendNotification(eq("sender-1"), captor.capture());
        assertThat(captor.getAllValues()).allSatisfy(notification -> {
            assertThat(notification.getType()).isEqualTo(NotificationType.DELETED);
            assertThat(notification.getMessageId()).isEqualTo(7L);
            assertThat(notification.getChatId()).isEqualTo("chat-1");
            assertThat(notification.getSenderId()).isEqualTo("sender-1");
            assertThat(notification.getRecipientId()).isEqualTo("recipient-1");
        });
    }

    @Test
    void senderDeletesOwnImageMessageAndFileIsDeleted() {
        Message message = message(8L, MessageType.IMAGE, "/tmp/image.jpg");
        when(messageRepository.findById(8L)).thenReturn(Optional.of(message));
        when(authentication.getName()).thenReturn("sender-1");

        messageService.deleteMessage(8L, authentication);

        verify(messageRepository).delete(message);
        verify(fileService).deleteFile("/tmp/image.jpg");
    }

    @Test
    void nonSenderGets404AndNothingIsDeletedOrNotified() {
        Message message = message(9L, MessageType.TEXT, null);
        when(messageRepository.findById(9L)).thenReturn(Optional.of(message));
        when(authentication.getName()).thenReturn("recipient-1");

        assertThatThrownBy(() -> messageService.deleteMessage(9L, authentication))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));

        verify(messageRepository, never()).delete(any(Message.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    @Test
    void unknownMessageGets404() {
        when(messageRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> messageService.deleteMessage(99L, authentication))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));

        verify(messageRepository, never()).delete(any(Message.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    @Test
    void secondDeleteGets404() {
        Message message = message(10L, MessageType.TEXT, null);
        when(messageRepository.findById(10L)).thenReturn(Optional.of(message), Optional.empty());
        when(authentication.getName()).thenReturn("sender-1");

        messageService.deleteMessage(10L, authentication);

        assertThatThrownBy(() -> messageService.deleteMessage(10L, authentication))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
    }
}
