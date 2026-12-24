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
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class MessageServiceTest {

    private static final byte[] EBML_BYTES = {(byte) 0x1A, (byte) 0x45, (byte) 0xDF, (byte) 0xA3, 0x01, 0x02};
    private static final byte[] PNG_BYTES = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};

    @Mock
    private MessageRepository messageRepository;
    @Mock
    private ChatRepository chatRepository;
    @Mock
    private MessageMapper messageMapper;
    @Mock
    private FileService fileService;
    @Mock
    private NotificationService notificationService;

    @InjectMocks
    private MessageService messageService;

    @TempDir
    private Path tempDir;

    private Chat chat;
    private Authentication senderAuth;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        User sender = new User();
        sender.setId("sender-1");
        User recipient = new User();
        recipient.setId("recipient-1");
        chat = new Chat();
        chat.setId("chat-1");
        chat.setSender(sender);
        chat.setRecipient(recipient);

        senderAuth = mock(Authentication.class);
        when(senderAuth.getName()).thenReturn("sender-1");
        when(chatRepository.findById("chat-1")).thenReturn(Optional.of(chat));
        when(messageRepository.save(any(Message.class))).thenAnswer(invocation -> {
            Message message = invocation.getArgument(0);
            message.setId(42L);
            return message;
        });
    }

    private Authentication authFor(String userId) {
        Authentication authentication = mock(Authentication.class);
        when(authentication.getName()).thenReturn(userId);
        return authentication;
    }

    private Path writeTempMedia(String name, byte[] bytes) throws Exception {
        Path path = tempDir.resolve(name);
        Files.write(path, bytes);
        return path;
    }

    @Test
    void uploadDefaultsToImageWhenMessageTypeNull() throws Exception {
        byte[] pngBytes = "\u0089PNG\r\n\u001A\n".getBytes(StandardCharsets.ISO_8859_1);
        Path stored = writeTempMedia("image.png", pngBytes);
        when(fileService.saveFile(any(), eq("sender-1"), eq("png"))).thenReturn(stored.toString());
        MockMultipartFile file = new MockMultipartFile("file", "photo.png", "image/png", pngBytes);

        messageService.uploadMessageMedia("chat-1", file, null, senderAuth);

        ArgumentCaptor<Message> messageCaptor = ArgumentCaptor.forClass(Message.class);
        verify(messageRepository).save(messageCaptor.capture());
        assertThat(messageCaptor.getValue().getType()).isEqualTo(MessageType.IMAGE);

        ArgumentCaptor<Notification> notificationCaptor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), notificationCaptor.capture());
        Notification notification = notificationCaptor.getValue();
        assertThat(notification.getType()).isEqualTo(NotificationType.IMAGE);
        assertThat(notification.getMessageType()).isEqualTo(MessageType.IMAGE);
        assertThat(notification.getMessageId()).isEqualTo(42L);
        assertThat(notification.getMedia()).isEqualTo(pngBytes);
    }

    @Test
    void uploadAudioStoresAudioAndNotifiesWithoutMediaBytes() throws Exception {
        Path stored = writeTempMedia("voice.webm", EBML_BYTES);
        when(fileService.saveFile(any(), eq("sender-1"), eq("webm"))).thenReturn(stored.toString());
        MockMultipartFile file = new MockMultipartFile(
                "file", "voice.webm", "audio/webm;codecs=opus", EBML_BYTES);

        messageService.uploadMessageMedia("chat-1", file, MessageType.AUDIO, senderAuth);

        ArgumentCaptor<Message> messageCaptor = ArgumentCaptor.forClass(Message.class);
        verify(messageRepository).save(messageCaptor.capture());
        assertThat(messageCaptor.getValue().getType()).isEqualTo(MessageType.AUDIO);
        assertThat(messageCaptor.getValue().getMediaFilePath()).endsWith(".webm");

        ArgumentCaptor<Notification> notificationCaptor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), notificationCaptor.capture());
        Notification notification = notificationCaptor.getValue();
        assertThat(notification.getType()).isEqualTo(NotificationType.AUDIO);
        assertThat(notification.getMessageType()).isEqualTo(MessageType.AUDIO);
        assertThat(notification.getMessageId()).isEqualTo(42L);
        assertThat(notification.getMedia()).isNull();
    }

    static Stream<Arguments> uploadsByEachParticipant() {
        return Stream.of(
                Arguments.of(MessageType.IMAGE, "sender-1", "recipient-1", "Ada Lovelace"),
                Arguments.of(MessageType.IMAGE, "recipient-1", "sender-1", "Alan Turing"),
                Arguments.of(MessageType.AUDIO, "sender-1", "recipient-1", "Ada Lovelace"),
                Arguments.of(MessageType.AUDIO, "recipient-1", "sender-1", "Alan Turing")
        );
    }

    @ParameterizedTest
    @MethodSource("uploadsByEachParticipant")
    void uploadNotifiesWithTheUploadersNameAsChatName(MessageType type, String uploaderId, String notifiedId,
                                                      String expectedChatName) {
        chat.getSender().setFirstName("Ada");
        chat.getSender().setLastName("Lovelace");
        chat.getRecipient().setFirstName("Alan");
        chat.getRecipient().setLastName("Turing");
        MockMultipartFile file = type == MessageType.AUDIO
                ? new MockMultipartFile("file", "voice.webm", "audio/webm;codecs=opus", EBML_BYTES)
                : new MockMultipartFile("file", "photo.png", "image/png", PNG_BYTES);

        messageService.uploadMessageMedia("chat-1", file, type, authFor(uploaderId));

        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq(notifiedId), captor.capture());
        assertThat(captor.getValue().getChatName()).isEqualTo(expectedChatName);
    }

    @Test
    void uploadAudioRejectsBadEbmlSignature() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "voice.webm", "audio/webm;codecs=opus", "not a webm file".getBytes());

        assertThatThrownBy(() -> messageService.uploadMessageMedia("chat-1", file, MessageType.AUDIO, senderAuth))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
        verifyNoInteractions(fileService, notificationService);
        verify(messageRepository, never()).save(any());
    }

    @Test
    void uploadAudioRejectsWrongContentType() {
        MockMultipartFile file = new MockMultipartFile("file", "voice.webm", "text/plain", EBML_BYTES);

        assertThatThrownBy(() -> messageService.uploadMessageMedia("chat-1", file, MessageType.AUDIO, senderAuth))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
        verifyNoInteractions(fileService, notificationService);
        verify(messageRepository, never()).save(any());
    }

    @Test
    void uploadRejectsTextAndVideoTypes() {
        MockMultipartFile file = new MockMultipartFile("file", "voice.webm", "audio/webm", EBML_BYTES);

        for (MessageType type : new MessageType[]{MessageType.TEXT, MessageType.VIDEO}) {
            assertThatThrownBy(() -> messageService.uploadMessageMedia("chat-1", file, type, senderAuth))
                    .isInstanceOf(ResponseStatusException.class)
                    .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                            .isEqualTo(HttpStatus.BAD_REQUEST));
        }
        verifyNoInteractions(fileService, notificationService);
        verify(messageRepository, never()).save(any());
    }

    static Stream<Arguments> supportedImages() {
        return Stream.of(
                Arguments.of("\u00FF\u00D8\u00FF\u00E0", "jpg"),
                Arguments.of("\u0089PNG\r\n\u001A\n", "png"),
                Arguments.of("GIF87a", "gif"),
                Arguments.of("GIF89a", "gif"),
                Arguments.of("RIFF\u0001\u0002\u0003\u0004WEBPVP8 ", "webp")
        );
    }

    @ParameterizedTest
    @MethodSource("supportedImages")
    void uploadImageIsStoredWithTheExtensionOfItsContent(String content, String extension) {
        MockMultipartFile file = new MockMultipartFile("file", "misnamed.mp4", "video/mp4",
                content.getBytes(StandardCharsets.ISO_8859_1));

        messageService.uploadMessageMedia("chat-1", file, MessageType.IMAGE, senderAuth);

        verify(fileService).saveFile(file, "sender-1", extension);
        verify(messageRepository).save(any());
    }

    static Stream<Arguments> unsupportedImages() {
        return Stream.of(
                Arguments.of("<svg xmlns=\"http://www.w3.org/2000/svg\"/>", MessageType.IMAGE),
                Arguments.of("\u0000\u0000\u0000\u0020ftypisom", MessageType.IMAGE),
                Arguments.of("\u0000\u0000\u0000\u0014ftypqt  ", MessageType.IMAGE),
                Arguments.of("ID3\u0004", MessageType.IMAGE),
                Arguments.of("RIFF\u0001\u0002\u0003\u0004WAVE", MessageType.IMAGE),
                Arguments.of("\u0089PNG", MessageType.IMAGE),
                Arguments.of("", MessageType.IMAGE),
                Arguments.of("not an image", null)
        );
    }

    @ParameterizedTest
    @MethodSource("unsupportedImages")
    void uploadImageRejectsOtherContentDespiteImageNameAndType(String content, MessageType type) {
        MockMultipartFile file = new MockMultipartFile("file", "photo.png", "image/png",
                content.getBytes(StandardCharsets.ISO_8859_1));

        assertThatThrownBy(() -> messageService.uploadMessageMedia("chat-1", file, type, senderAuth))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
        verifyNoInteractions(fileService, notificationService);
        verify(messageRepository, never()).save(any());
    }

    @Test
    void uploadImageRejectsNonParticipant() {
        byte[] pngBytes = {(byte) 0x89, 'P', 'N', 'G'};
        MockMultipartFile file = new MockMultipartFile("file", "photo.png", "image/png", pngBytes);

        assertThatThrownBy(() -> messageService.uploadMessageMedia("chat-1", file, MessageType.IMAGE, authFor("outsider-1")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verifyNoInteractions(fileService, notificationService);
        verify(messageRepository, never()).save(any());
    }

    @Test
    void uploadAudioRejectsNonParticipant() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "voice.webm", "audio/webm;codecs=opus", EBML_BYTES);

        assertThatThrownBy(() -> messageService.uploadMessageMedia("chat-1", file, MessageType.AUDIO, authFor("outsider-1")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verifyNoInteractions(fileService, notificationService);
        verify(messageRepository, never()).save(any());
    }

    private Message audioMessage(Path mediaPath) {
        Message message = new Message();
        message.setId(7L);
        message.setChat(chat);
        message.setType(MessageType.AUDIO);
        message.setSenderId("sender-1");
        message.setRecipientId("recipient-1");
        message.setMediaFilePath(mediaPath.toString());
        return message;
    }

    @Test
    void getMessageMediaReturnsBytesToParticipants() throws Exception {
        Path stored = writeTempMedia("voice.webm", EBML_BYTES);
        when(messageRepository.findById(7L)).thenReturn(Optional.of(audioMessage(stored)));

        ResponseEntity<byte[]> asSender = messageService.getMessageMedia(7L, authFor("sender-1"));
        ResponseEntity<byte[]> asRecipient = messageService.getMessageMedia(7L, authFor("recipient-1"));

        assertThat(asSender.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(asSender.getBody()).isEqualTo(EBML_BYTES);
        assertThat(asSender.getHeaders().getContentType()).isEqualTo(MediaType.parseMediaType("audio/webm"));
        assertThat(asRecipient.getBody()).isEqualTo(EBML_BYTES);
    }

    @Test
    void getMessageMediaDeniesNonParticipant() throws Exception {
        Path stored = writeTempMedia("voice.webm", EBML_BYTES);
        when(messageRepository.findById(7L)).thenReturn(Optional.of(audioMessage(stored)));

        assertThatThrownBy(() -> messageService.getMessageMedia(7L, authFor("outsider-1")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
    }

    @Test
    void getMessageMediaUnknownMessageReturns404() {
        when(messageRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> messageService.getMessageMedia(99L, senderAuth))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
    }

    @Test
    void getMessageMediaMissingFileReturns404() {
        Message message = audioMessage(tempDir.resolve("missing.webm"));
        when(messageRepository.findById(7L)).thenReturn(Optional.of(message));

        assertThatThrownBy(() -> messageService.getMessageMedia(7L, senderAuth))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
    }

    private Message deletableMessage(Long id, MessageType type, String mediaFilePath) {
        Message message = new Message();
        message.setId(id);
        message.setChat(chat);
        message.setSenderId("sender-1");
        message.setRecipientId("recipient-1");
        message.setType(type);
        message.setState(MessageState.SEEN);
        message.setContent("hello");
        message.setMediaFilePath(mediaFilePath);
        return message;
    }

    private void stubMapperWithId() {
        when(messageMapper.toMessageResponse(any(Message.class))).thenAnswer(invocation -> {
            Message message = invocation.getArgument(0);
            return MessageResponse.builder().id(message.getId()).type(message.getType()).build();
        });
    }

    @Test
    void saveMessageReturnsCreatedMessageWithId() {
        stubMapperWithId();
        MessageRequest request = MessageRequest.builder()
                .chatId("chat-1").senderId("sender-1").recipientId("recipient-1")
                .content("hello").messageType(MessageType.TEXT).build();

        MessageResponse response = messageService.saveMessage(request, senderAuth);

        assertThat(response.getId()).isEqualTo(42L);
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        assertThat(captor.getValue().getType()).isEqualTo(NotificationType.MESSAGE);
        assertThat(captor.getValue().getMessageId()).isEqualTo(42L);
    }

    @Test
    void saveMessageDefersNotificationUntilAfterCommit() {
        stubMapperWithId();
        MessageRequest request = MessageRequest.builder()
                .chatId("chat-1").senderId("sender-1").recipientId("recipient-1")
                .content("hello").messageType(MessageType.TEXT).build();

        TransactionSynchronizationManager.initSynchronization();
        try {
            messageService.saveMessage(request, senderAuth);

            var synchronizations = TransactionSynchronizationManager.getSynchronizations();
            assertThat(synchronizations).hasSize(1);
            verify(notificationService, never()).sendNotification(anyString(), any());

            synchronizations.forEach(TransactionSynchronization::afterCommit);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }

        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        assertThat(captor.getValue().getType()).isEqualTo(NotificationType.MESSAGE);
        assertThat(captor.getValue().getMessageId()).isEqualTo(42L);
    }

    @Test
    void saveMessageIgnoresBodySenderAndRecipientAndDerivesFromAuthAndChat() {
        stubMapperWithId();
        MessageRequest request = MessageRequest.builder()
                .chatId("chat-1").senderId("recipient-1").recipientId("outsider-1")
                .content("hello").messageType(MessageType.TEXT).build();

        messageService.saveMessage(request, senderAuth);

        ArgumentCaptor<Message> messageCaptor = ArgumentCaptor.forClass(Message.class);
        verify(messageRepository).save(messageCaptor.capture());
        assertThat(messageCaptor.getValue().getSenderId()).isEqualTo("sender-1");
        assertThat(messageCaptor.getValue().getRecipientId()).isEqualTo("recipient-1");
        verify(notificationService).sendNotification(eq("recipient-1"), any(Notification.class));
    }

    @Test
    void saveMessageByRecipientDerivesOtherParticipantAsRecipient() {
        stubMapperWithId();
        MessageRequest request = MessageRequest.builder()
                .chatId("chat-1").senderId("outsider-1").recipientId("outsider-1")
                .content("hello").messageType(MessageType.TEXT).build();

        messageService.saveMessage(request, authFor("recipient-1"));

        ArgumentCaptor<Message> messageCaptor = ArgumentCaptor.forClass(Message.class);
        verify(messageRepository).save(messageCaptor.capture());
        assertThat(messageCaptor.getValue().getSenderId()).isEqualTo("recipient-1");
        assertThat(messageCaptor.getValue().getRecipientId()).isEqualTo("sender-1");
    }

    @Test
    void saveMessageRejectsNonParticipantWith404() {
        MessageRequest request = MessageRequest.builder()
                .chatId("chat-1").senderId("outsider-1").recipientId("recipient-1")
                .content("hello").messageType(MessageType.TEXT).build();

        assertThatThrownBy(() -> messageService.saveMessage(request, authFor("outsider-1")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verify(messageRepository, never()).save(any(Message.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    @Test
    void saveMessageMissingChatGets404() {
        when(chatRepository.findById("missing-chat")).thenReturn(Optional.empty());
        MessageRequest request = MessageRequest.builder()
                .chatId("missing-chat").senderId("sender-1").recipientId("recipient-1")
                .content("hello").messageType(MessageType.TEXT).build();

        assertThatThrownBy(() -> messageService.saveMessage(request, senderAuth))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verify(messageRepository, never()).save(any(Message.class));
    }

    @Test
    void findChatMessagesReturnsHistoryToParticipant() {
        Message message = new Message();
        message.setId(5L);
        when(messageRepository.findMessagesByChatId("chat-1")).thenReturn(java.util.List.of(message));
        when(messageMapper.toMessageResponse(message)).thenReturn(MessageResponse.builder().id(5L).build());

        assertThat(messageService.findChatMessages("chat-1", senderAuth))
                .extracting(MessageResponse::getId).containsExactly(5L);
    }

    @Test
    void findChatMessagesRejectsNonParticipantWith404() {
        assertThatThrownBy(() -> messageService.findChatMessages("chat-1", authFor("outsider-1")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verify(messageRepository, never()).findMessagesByChatId(anyString());
    }

    @Test
    void findChatMessagesMissingChatGets404() {
        when(chatRepository.findById("missing-chat")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> messageService.findChatMessages("missing-chat", senderAuth))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verify(messageRepository, never()).findMessagesByChatId(anyString());
    }

    @Test
    void setMessagesToSeenByParticipantMarksSeenAndNotifiesOtherParty() {
        messageService.setMessagesToSeen("chat-1", senderAuth);

        verify(messageRepository).setMessagesToSeenByChat("chat-1", MessageState.SEEN, "sender-1");
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        Notification notification = captor.getValue();
        assertThat(notification.getType()).isEqualTo(NotificationType.SEEN);
        assertThat(notification.getChatId()).isEqualTo("chat-1");
        assertThat(notification.getSenderId()).isEqualTo("sender-1");
        assertThat(notification.getRecipientId()).isEqualTo("recipient-1");
    }

    @Test
    void setMessagesToSeenRejectsNonParticipantWith404() {
        assertThatThrownBy(() -> messageService.setMessagesToSeen("chat-1", authFor("outsider-1")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verify(messageRepository, never()).setMessagesToSeenByChat(anyString(), any(), anyString());
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    @Test
    void setMessagesToSeenMissingChatGets404() {
        when(chatRepository.findById("missing-chat")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> messageService.setMessagesToSeen("missing-chat", senderAuth))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verify(messageRepository, never()).setMessagesToSeenByChat(anyString(), any(), anyString());
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    @Test
    void uploadMessageMediaReturnsCreatedMessageWithId() {
        stubMapperWithId();
        when(fileService.saveFile(any(), eq("sender-1"), eq("jpg"))).thenReturn("/tmp/image.jpg");

        MessageResponse response = messageService.uploadMessageMedia("chat-1",
                new MockMultipartFile("file", "image.jpg", "image/jpeg", new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF}),
                MessageType.IMAGE, senderAuth);

        assertThat(response.getId()).isEqualTo(42L);
    }

    @Test
    void senderDeletesOwnTextMessageAndBothSidesAreNotified() {
        Message message = deletableMessage(7L, MessageType.TEXT, null);
        when(messageRepository.findById(7L)).thenReturn(Optional.of(message));

        messageService.deleteMessage(7L, senderAuth);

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

    private static Stream<Arguments> ownMediaDeletableMessages() {
        return Stream.of(
                Arguments.of(8L, MessageType.IMAGE, "/tmp/image.jpg"),
                Arguments.of(9L, MessageType.AUDIO, "/tmp/voice.webm"));
    }

    @ParameterizedTest
    @MethodSource("ownMediaDeletableMessages")
    void senderDeletesOwnMediaMessageAndFileIsDeleted(Long messageId, MessageType type, String mediaFilePath) {
        Message message = deletableMessage(messageId, type, mediaFilePath);
        when(messageRepository.findById(messageId)).thenReturn(Optional.of(message));

        messageService.deleteMessage(messageId, senderAuth);

        verify(messageRepository).delete(message);
        verify(fileService).deleteFile(mediaFilePath);
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        verify(notificationService).sendNotification(eq("sender-1"), captor.capture());
        assertThat(captor.getAllValues()).allSatisfy(notification -> {
            assertThat(notification.getType()).isEqualTo(NotificationType.DELETED);
            assertThat(notification.getMessageId()).isEqualTo(messageId);
            assertThat(notification.getChatId()).isEqualTo("chat-1");
            assertThat(notification.getSenderId()).isEqualTo("sender-1");
            assertThat(notification.getRecipientId()).isEqualTo("recipient-1");
        });
    }

    @Test
    void nonSenderDeleteGets404AndNothingIsDeletedOrNotified() {
        Message message = deletableMessage(11L, MessageType.TEXT, null);
        when(messageRepository.findById(11L)).thenReturn(Optional.of(message));

        assertThatThrownBy(() -> messageService.deleteMessage(11L, authFor("recipient-1")))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        verify(messageRepository, never()).delete(any(Message.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    @Test
    void unknownMessageDeleteGets404() {
        when(messageRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> messageService.deleteMessage(99L, senderAuth))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        verify(messageRepository, never()).delete(any(Message.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    private Message editableMessage(Long id, MessageType type, MessageState state, String content, LocalDateTime editedAt) {
        Message message = deletableMessage(id, type, null);
        message.setState(state);
        message.setContent(content);
        message.setEditedAt(editedAt);
        message.setCreatedDate(LocalDateTime.of(2026, 1, 1, 9, 0));
        return message;
    }

    private void stubFullMapper() {
        when(messageRepository.save(any(Message.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(messageMapper.toMessageResponse(any(Message.class))).thenAnswer(invocation -> {
            Message message = invocation.getArgument(0);
            return MessageResponse.builder().id(message.getId()).content(message.getContent())
                    .type(message.getType()).state(message.getState()).editedAt(message.getEditedAt())
                    .createdAt(message.getCreatedDate()).senderId(message.getSenderId())
                    .recipientId(message.getRecipientId()).build();
        });
    }

    @Test
    void ownerEditsOwnTextMessageAndBothSidesAreNotified() {
        stubFullMapper();
        Message message = editableMessage(21L, MessageType.TEXT, MessageState.SENT, "hello", null);
        when(messageRepository.findById(21L)).thenReturn(Optional.of(message));

        MessageResponse response = messageService.editMessage(21L, new EditMessageRequest("hello updated"), senderAuth);

        assertThat(response.getContent()).isEqualTo("hello updated");
        assertThat(response.getEditedAt()).isNotNull();
        assertThat(message.getEditedAt()).isEqualTo(response.getEditedAt());
        assertThat(message.getState()).isEqualTo(MessageState.SENT);
        assertThat(message.getType()).isEqualTo(MessageType.TEXT);
        assertThat(message.getCreatedDate()).isEqualTo(LocalDateTime.of(2026, 1, 1, 9, 0));
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        verify(notificationService).sendNotification(eq("sender-1"), captor.capture());
        assertThat(captor.getAllValues()).allSatisfy(notification -> {
            assertThat(notification.getType()).isEqualTo(NotificationType.EDIT);
            assertThat(notification.getMessageId()).isEqualTo(21L);
            assertThat(notification.getChatId()).isEqualTo("chat-1");
            assertThat(notification.getSenderId()).isEqualTo("sender-1");
            assertThat(notification.getRecipientId()).isEqualTo("recipient-1");
            assertThat(notification.getContent()).isEqualTo("hello updated");
            assertThat(notification.getEditedAt()).isEqualTo(message.getEditedAt());
        });
    }

    @Test
    void ownerEditsSeenMessageKeepsSeenState() {
        stubFullMapper();
        Message message = editableMessage(22L, MessageType.TEXT, MessageState.SEEN, "hello", null);
        when(messageRepository.findById(22L)).thenReturn(Optional.of(message));

        MessageResponse response = messageService.editMessage(22L, new EditMessageRequest("edited seen"), senderAuth);

        assertThat(response.getContent()).isEqualTo("edited seen");
        assertThat(response.getState()).isEqualTo(MessageState.SEEN);
        assertThat(message.getState()).isEqualTo(MessageState.SEEN);
    }

    @Test
    void nonOwnerEditGets404AndNothingChangesOrNotifies() {
        Message message = editableMessage(23L, MessageType.TEXT, MessageState.SENT, "hello", null);
        when(messageRepository.findById(23L)).thenReturn(Optional.of(message));

        assertThatThrownBy(() -> messageService.editMessage(23L, new EditMessageRequest("hijacked"), authFor("recipient-1")))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        assertThat(message.getContent()).isEqualTo("hello");
        assertThat(message.getEditedAt()).isNull();
        verify(messageRepository, never()).save(any(Message.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    @Test
    void missingMessageEditGets404() {
        when(messageRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> messageService.editMessage(99L, new EditMessageRequest("x"), senderAuth))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        verify(messageRepository, never()).save(any(Message.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    private static Stream<Arguments> nonTextEditableMessages() {
        return Stream.of(
                Arguments.of(24L, MessageType.IMAGE),
                Arguments.of(25L, MessageType.AUDIO));
    }

    @ParameterizedTest
    @MethodSource("nonTextEditableMessages")
    void nonTextMessageEditGets400(Long messageId, MessageType type) {
        Message message = editableMessage(messageId, type, MessageState.SENT, "original", null);
        when(messageRepository.findById(messageId)).thenReturn(Optional.of(message));

        assertThatThrownBy(() -> messageService.editMessage(messageId, new EditMessageRequest("changed"), senderAuth))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        assertThat(message.getContent()).isEqualTo("original");
        verify(messageRepository, never()).save(any(Message.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    @Test
    void unchangedContentEditIsNoOp() {
        stubFullMapper();
        LocalDateTime previousEditedAt = LocalDateTime.of(2026, 1, 2, 10, 0);
        Message message = editableMessage(26L, MessageType.TEXT, MessageState.SEEN, "same", previousEditedAt);
        when(messageRepository.findById(26L)).thenReturn(Optional.of(message));

        MessageResponse response = messageService.editMessage(26L, new EditMessageRequest("same"), senderAuth);

        assertThat(response.getContent()).isEqualTo("same");
        assertThat(response.getEditedAt()).isEqualTo(previousEditedAt);
        assertThat(message.getEditedAt()).isEqualTo(previousEditedAt);
        verify(messageRepository, never()).save(any(Message.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    private Message pinnableMessage(Long id, String senderId, String recipientId) {
        Message message = new Message();
        message.setId(id);
        message.setChat(chat);
        message.setSenderId(senderId);
        message.setRecipientId(recipientId);
        message.setType(MessageType.TEXT);
        message.setContent("msg " + id);
        return message;
    }

    @Test
    void participantPinsOwnMessageAndBothNotified() {
        Message message = pinnableMessage(31L, "sender-1", "recipient-1");
        when(messageRepository.findById(31L)).thenReturn(Optional.of(message));

        PinMessageResponse response = messageService.pinMessage(31L, senderAuth);

        assertThat(response.chatId()).isEqualTo("chat-1");
        assertThat(response.pinnedMessageId()).isEqualTo(31L);
        assertThat(chat.getPinnedMessage()).isSameAs(message);
        verify(chatRepository).save(chat);
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        verify(notificationService).sendNotification(eq("sender-1"), captor.capture());
        assertThat(captor.getAllValues()).allSatisfy(n -> {
            assertThat(n.getType()).isEqualTo(NotificationType.PIN);
            assertThat(n.getMessageId()).isEqualTo(31L);
            assertThat(n.getPinnedMessageId()).isEqualTo(31L);
            assertThat(n.getChatId()).isEqualTo("chat-1");
            assertThat(n.getSenderId()).isEqualTo("sender-1");
            assertThat(n.getRecipientId()).isEqualTo("recipient-1");
        });
    }

    @Test
    void participantPinsOthersMessageReplacingPreviousPin() {
        Message first = pinnableMessage(32L, "recipient-1", "sender-1");
        Message second = pinnableMessage(33L, "sender-1", "recipient-1");
        when(messageRepository.findById(32L)).thenReturn(Optional.of(first));
        when(messageRepository.findById(33L)).thenReturn(Optional.of(second));

        messageService.pinMessage(32L, authFor("recipient-1"));
        PinMessageResponse response = messageService.pinMessage(33L, authFor("recipient-1"));

        assertThat(response.pinnedMessageId()).isEqualTo(33L);
        assertThat(chat.getPinnedMessage()).isSameAs(second);
    }

    @Test
    void pinSameMessageTwiceIsIdempotent() {
        Message message = pinnableMessage(34L, "sender-1", "recipient-1");
        when(messageRepository.findById(34L)).thenReturn(Optional.of(message));

        messageService.pinMessage(34L, senderAuth);
        PinMessageResponse response = messageService.pinMessage(34L, senderAuth);

        assertThat(response.pinnedMessageId()).isEqualTo(34L);
        assertThat(chat.getPinnedMessage()).isSameAs(message);
        // Second pin does not save again (already pinned).
        verify(chatRepository, org.mockito.Mockito.times(1)).save(chat);
    }

    @Test
    void nonParticipantPinAndUnpinGet404NoSaveOrNotify() {
        Message message = pinnableMessage(35L, "sender-1", "recipient-1");
        when(messageRepository.findById(35L)).thenReturn(Optional.of(message));

        assertThatThrownBy(() -> messageService.pinMessage(35L, authFor("outsider-1")))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        assertThatThrownBy(() -> messageService.unpinMessage(35L, authFor("outsider-1")))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        verify(chatRepository, never()).save(any(Chat.class));
        verify(notificationService, never()).sendNotification(anyString(), any());
        assertThat(chat.getPinnedMessage()).isNull();
    }

    @Test
    void missingMessagePinAndUnpinGet404() {
        when(messageRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> messageService.pinMessage(99L, senderAuth))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        assertThatThrownBy(() -> messageService.unpinMessage(99L, senderAuth))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        verify(notificationService, never()).sendNotification(anyString(), any());
    }

    @Test
    void unpinPinnedMessageClearsPinAndNotifiesBoth() {
        Message message = pinnableMessage(36L, "sender-1", "recipient-1");
        chat.setPinnedMessage(message);
        when(messageRepository.findById(36L)).thenReturn(Optional.of(message));

        PinMessageResponse response = messageService.unpinMessage(36L, authFor("recipient-1"));

        assertThat(response.pinnedMessageId()).isNull();
        assertThat(chat.getPinnedMessage()).isNull();
        verify(chatRepository).save(chat);
        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationService).sendNotification(eq("sender-1"), captor.capture());
        verify(notificationService).sendNotification(eq("recipient-1"), captor.capture());
        assertThat(captor.getAllValues()).allSatisfy(n -> {
            assertThat(n.getType()).isEqualTo(NotificationType.UNPIN);
            assertThat(n.getMessageId()).isEqualTo(36L);
            assertThat(n.getPinnedMessageId()).isNull();
            assertThat(n.getSenderId()).isEqualTo("recipient-1");
            assertThat(n.getRecipientId()).isEqualTo("sender-1");
        });
    }

    @Test
    void unpinNonPinnedMessageLeavesExistingPinIntact() {
        Message pinned = pinnableMessage(37L, "sender-1", "recipient-1");
        Message other = pinnableMessage(38L, "sender-1", "recipient-1");
        chat.setPinnedMessage(pinned);
        when(messageRepository.findById(38L)).thenReturn(Optional.of(other));

        PinMessageResponse response = messageService.unpinMessage(38L, senderAuth);

        assertThat(response.pinnedMessageId()).isEqualTo(37L);
        assertThat(chat.getPinnedMessage()).isSameAs(pinned);
        verify(chatRepository, never()).save(any(Chat.class));
    }

    @Test
    void deletingPinnedMessageClearsChatPin() {
        Message message = deletableMessage(39L, MessageType.TEXT, null);
        chat.setPinnedMessage(message);
        when(messageRepository.findById(39L)).thenReturn(Optional.of(message));

        messageService.deleteMessage(39L, senderAuth);

        assertThat(chat.getPinnedMessage()).isNull();
        verify(chatRepository).save(chat);
        verify(messageRepository).delete(message);
    }

    @Test
    void deletingNonPinnedMessageLeavesPinIntact() {
        Message pinned = pinnableMessage(40L, "sender-1", "recipient-1");
        Message message = deletableMessage(41L, MessageType.TEXT, null);
        chat.setPinnedMessage(pinned);
        when(messageRepository.findById(41L)).thenReturn(Optional.of(message));

        messageService.deleteMessage(41L, senderAuth);

        assertThat(chat.getPinnedMessage()).isSameAs(pinned);
        verify(chatRepository, never()).save(any(Chat.class));
    }

    @Test
    void secondDeleteGets404() {
        Message message = deletableMessage(12L, MessageType.TEXT, null);
        when(messageRepository.findById(12L)).thenReturn(Optional.of(message), Optional.empty());

        messageService.deleteMessage(12L, senderAuth);

        assertThatThrownBy(() -> messageService.deleteMessage(12L, senderAuth))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
    }
}
