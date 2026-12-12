package com.SwiftChat.SwiftChat.message;

import com.SwiftChat.SwiftChat.chat.Chat;
import com.SwiftChat.SwiftChat.chat.ChatRepository;
import com.SwiftChat.SwiftChat.file.FileService;
import com.SwiftChat.SwiftChat.file.FileUtils;
import com.SwiftChat.SwiftChat.notification.Notification;
import com.SwiftChat.SwiftChat.notification.NotificationService;
import com.SwiftChat.SwiftChat.notification.NotificationType;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

@Service
@RequiredArgsConstructor
public class MessageService {

    private final MessageRepository messageRepository;
    private final ChatRepository chatRepository;
    private final MessageMapper messageMapper;
    private final FileService fileService;
    private final NotificationService notificationService;

    public void saveMessage(MessageRequest messageRequest) {
        Chat chat = chatRepository.findById(messageRequest.getChatId())
                .orElseThrow(() -> new EntityNotFoundException("Chat with id " + messageRequest.getChatId() + " not found"));
        Message message = new Message();
        message.setContent(messageRequest.getContent());
        message.setChat(chat);
        message.setSenderId(messageRequest.getSenderId());
        message.setRecipientId(messageRequest.getRecipientId());
        message.setType(messageRequest.getMessageType());
        message.setState(MessageState.SENT);

        messageRepository.save(message);
        Notification notification = Notification.builder()
                .chatId(chat.getId())
                .messageType(message.getType())
                .content(message.getContent())
                .senderId(message.getSenderId())
                .recipientId(message.getRecipientId())
                .type(NotificationType.MESSAGE)
                .chatName(chat.getTargetChatName(message.getSenderId()))
                .build();
        notificationService.sendNotification(message.getRecipientId(), notification);
    }

    public List<MessageResponse> findChatMessages(String chatId) {
        return messageRepository.findMessagesByChatId(chatId)
                .stream()
                .map(messageMapper::toMessageResponse)
                .toList();
    }

    @Transactional
    public void setMessagesToSeen(String chatId, Authentication authentication) {
        Chat chat = chatRepository.findById(chatId)
                .orElseThrow(() -> new EntityNotFoundException("Chat with id " + chatId + " not found"));
        final String recipientId = getRecipientId(chat, authentication);
        messageRepository.setMessagesToSeenByChat(chat.getId(), MessageState.SEEN, authentication.getName());
        Notification notification = Notification.builder()
                .chatId(chat.getId())
                .senderId(getSenderId(chat, authentication))
                .recipientId(recipientId)
                .type(NotificationType.SEEN)
                .build();
        notificationService.sendNotification(recipientId, notification);
    }

    public void uploadMessageMedia(String chatId, MultipartFile file, MessageType messageType, Authentication authentication) {
        Chat chat = chatRepository.findById(chatId)
                .orElseThrow(() -> new EntityNotFoundException("Chat with id " + chatId + " not found"));
        String userId = authentication.getName();
        if (!userId.equals(chat.getSender().getId()) && !userId.equals(chat.getRecipient().getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Chat not found");
        }
        final String senderId = getSenderId(chat, authentication);
        final String recipientId = getRecipientId(chat, authentication);

        final MessageType type = messageType == null ? MessageType.IMAGE : messageType;
        if (type != MessageType.IMAGE && type != MessageType.AUDIO) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "messageType must be IMAGE or AUDIO for media upload");
        }
        if (type == MessageType.AUDIO) {
            validateAudioUpload(file);
        }

        final String filePath = type == MessageType.AUDIO
                ? fileService.saveFile(file, senderId, "webm")
                : fileService.saveFile(file, senderId);

        Message message = new Message();
        message.setChat(chat);
        message.setSenderId(senderId);
        message.setRecipientId(recipientId);
        message.setType(type);
        message.setState(MessageState.SENT);
        message.setMediaFilePath(filePath);
        final Message savedMessage = messageRepository.save(message);
        Notification notification = Notification.builder()
                .chatId(chat.getId())
                .messageId(savedMessage.getId())
                .messageType(type)
                .senderId(senderId)
                .recipientId(recipientId)
                .type(type == MessageType.AUDIO ? NotificationType.AUDIO : NotificationType.IMAGE)
                .media(type == MessageType.AUDIO ? null : FileUtils.readFileFromLocation(filePath))
                .build();
        notificationService.sendNotification(recipientId, notification);
    }

    public ResponseEntity<byte[]> getMessageMedia(Long messageId, Authentication authentication) {
        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"));
        Chat chat = message.getChat();
        String userId = authentication.getName();
        if (chat == null || chat.getSender() == null || chat.getRecipient() == null
                || (!userId.equals(chat.getSender().getId()) && !userId.equals(chat.getRecipient().getId()))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found");
        }
        String filePath = message.getMediaFilePath();
        if (filePath == null || filePath.isBlank() || !Files.exists(Path.of(filePath))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Message media not found");
        }
        return ResponseEntity.ok()
                .contentType(resolveMediaContentType(message))
                .body(FileUtils.readFileFromLocation(filePath));
    }

    private void validateAudioUpload(MultipartFile file) {
        String contentType = file.getContentType() == null ? "" : file.getContentType().toLowerCase();
        boolean webmContentType = contentType.startsWith("audio/webm") || contentType.startsWith("video/webm");
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Could not read uploaded audio");
        }
        boolean ebmlSignature = bytes.length >= 4
                && bytes[0] == (byte) 0x1A && bytes[1] == (byte) 0x45
                && bytes[2] == (byte) 0xDF && bytes[3] == (byte) 0xA3;
        if (!webmContentType || !ebmlSignature) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Audio uploads must be WebM audio");
        }
    }

    private MediaType resolveMediaContentType(Message message) {
        if (message.getType() == MessageType.AUDIO) {
            return MediaType.parseMediaType("audio/webm");
        }
        return MediaTypeFactory.getMediaType(message.getMediaFilePath())
                .orElse(MediaType.APPLICATION_OCTET_STREAM);
    }

    private String getSenderId(Chat chat, Authentication authentication) {
        if (chat.getSender().getId().equals(authentication.getName())) {
            return chat.getSender().getId();
        }
        return chat.getRecipient().getId();
    }

    private String getRecipientId(Chat chat, Authentication authentication) {
        if (chat.getSender().getId().equals(authentication.getName())) {
            return chat.getRecipient().getId();
        }
        return chat.getSender().getId();
    }
}
