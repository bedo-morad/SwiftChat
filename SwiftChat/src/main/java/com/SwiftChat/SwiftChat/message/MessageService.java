package com.SwiftChat.SwiftChat.message;

import com.SwiftChat.SwiftChat.chat.Chat;
import com.SwiftChat.SwiftChat.chat.ChatRepository;
import com.SwiftChat.SwiftChat.file.FileService;
import com.SwiftChat.SwiftChat.file.FileUtils;
import com.SwiftChat.SwiftChat.notification.Notification;
import com.SwiftChat.SwiftChat.notification.NotificationService;
import com.SwiftChat.SwiftChat.notification.NotificationType;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDateTime;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Objects;

@Service
@RequiredArgsConstructor
@Slf4j
public class MessageService {

    private final MessageRepository messageRepository;
    private final ChatRepository chatRepository;
    private final MessageMapper messageMapper;
    private final FileService fileService;
    private final NotificationService notificationService;

    @Transactional
    public MessageResponse saveMessage(MessageRequest messageRequest, Authentication authentication) {
        Chat chat = requireParticipantChat(messageRequest.getChatId(), authentication);
        final String senderId = authentication.getName();
        final String recipientId = getRecipientId(chat, authentication);
        Message message = new Message();
        message.setContent(messageRequest.getContent());
        message.setChat(chat);
        message.setSenderId(senderId);
        message.setRecipientId(recipientId);
        message.setType(messageRequest.getMessageType());
        message.setState(MessageState.SENT);

        Message savedMessage = messageRepository.save(message);
        Notification notification = notificationBuilder(NotificationType.MESSAGE, chat.getId(), savedMessage.getId(),
                        savedMessage.getSenderId(), savedMessage.getRecipientId())
                .messageType(savedMessage.getType())
                .content(savedMessage.getContent())
                .chatName(chat.getTargetChatName(savedMessage.getSenderId()))
                .build();
        registerAfterCommit(() -> notificationService.sendNotification(savedMessage.getRecipientId(), notification));
        log.info("Saved message {} in chat {}", savedMessage.getId(), chat.getId());
        return messageMapper.toMessageResponse(savedMessage);
    }

    public List<MessageResponse> findChatMessages(String chatId, Authentication authentication) {
        requireParticipantChat(chatId, authentication);
        return messageRepository.findMessagesByChatId(chatId)
                .stream()
                .map(messageMapper::toMessageResponse)
                .toList();
    }

    @Transactional
    public void setMessagesToSeen(String chatId, Authentication authentication) {
        Chat chat = requireParticipantChat(chatId, authentication);
        final String recipientId = getRecipientId(chat, authentication);
        messageRepository.setMessagesToSeenByChat(chat.getId(), MessageState.SEEN, authentication.getName());
        Notification notification = notificationBuilder(NotificationType.SEEN, chat.getId(), null,
                        getSenderId(chat, authentication), recipientId)
                .build();
        notificationService.sendNotification(recipientId, notification);
    }

    @Transactional
    public MessageResponse uploadMessageMedia(String chatId, MultipartFile file, MessageType messageType, Authentication authentication) {
        Chat chat = requireParticipantChat(chatId, authentication);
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
                : fileService.saveFile(file, senderId, requireImageExtension(file));

        Message message = new Message();
        message.setChat(chat);
        message.setSenderId(senderId);
        message.setRecipientId(recipientId);
        message.setType(type);
        message.setState(MessageState.SENT);
        message.setMediaFilePath(filePath);
        final Message savedMessage = messageRepository.save(message);
        Notification notification = notificationBuilder(
                        type == MessageType.AUDIO ? NotificationType.AUDIO : NotificationType.IMAGE,
                        chat.getId(), savedMessage.getId(), senderId, recipientId)
                .messageType(type)
                .chatName(chat.getTargetChatName(senderId))
                .media(type == MessageType.AUDIO ? null : FileUtils.readFileFromLocation(filePath))
                .build();
        registerAfterCommit(() -> notificationService.sendNotification(recipientId, notification));
        log.info("Uploaded {} message {} in chat {}", type, savedMessage.getId(), chat.getId());
        return messageMapper.toMessageResponse(savedMessage);
    }

    @Transactional
    public void deleteMessage(Long messageId, Authentication authentication) {
        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"));
        if (!message.getSenderId().equals(authentication.getName())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found");
        }
        final String chatId = message.getChat() != null ? message.getChat().getId() : null;
        final String senderId = message.getSenderId();
        final String recipientId = message.getRecipientId();
        final String mediaFilePath = message.getMediaFilePath();
        Chat chatEntity = message.getChat();
        if (chatEntity != null && chatEntity.getPinnedMessage() != null
                && Objects.equals(chatEntity.getPinnedMessage().getId(), messageId)) {
            chatEntity.setPinnedMessage(null);
            chatRepository.save(chatEntity);
        }
        messageRepository.delete(message);
        log.info("Deleted message {} from chat {}", messageId, chatId);

        Notification notification = notificationBuilder(NotificationType.DELETED, chatId, messageId, senderId, recipientId)
                .build();
        Runnable afterDelete = () -> {
            if (mediaFilePath != null && !mediaFilePath.isBlank()) {
                fileService.deleteFile(mediaFilePath);
            }
            notificationService.sendNotification(recipientId, notification);
            notificationService.sendNotification(senderId, notification);
        };
        registerAfterCommit(afterDelete);
    }

    @Transactional
    public MessageResponse editMessage(Long messageId, EditMessageRequest request, Authentication authentication) {
        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"));
        if (!message.getSenderId().equals(authentication.getName())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found");
        }
        if (message.getType() != MessageType.TEXT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only text messages can be edited");
        }
        String newContent = request.content();
        if (Objects.equals(message.getContent(), newContent)) {
            return messageMapper.toMessageResponse(message);
        }
        message.setContent(newContent);
        message.setEditedAt(LocalDateTime.now());
        Message savedMessage = messageRepository.save(message);
        log.info("Edited message {} in chat {}", savedMessage.getId(),
                savedMessage.getChat() != null ? savedMessage.getChat().getId() : null);
        final String chatId = savedMessage.getChat() != null ? savedMessage.getChat().getId() : null;
        final String senderId = savedMessage.getSenderId();
        final String recipientId = savedMessage.getRecipientId();
        Notification notification = notificationBuilder(NotificationType.EDIT, chatId, savedMessage.getId(), senderId, recipientId)
                .content(savedMessage.getContent())
                .messageType(savedMessage.getType())
                .editedAt(savedMessage.getEditedAt())
                .build();
        registerAfterCommit(() -> {
            notificationService.sendNotification(recipientId, notification);
            notificationService.sendNotification(senderId, notification);
        });
        return messageMapper.toMessageResponse(savedMessage);
    }

    @Transactional
    public PinMessageResponse pinMessage(Long messageId, Authentication authentication) {
        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"));
        String chatId = message.getChat() != null ? message.getChat().getId() : null;
        Chat chat = requireParticipantChat(chatId, authentication);
        boolean alreadyPinned = chat.getPinnedMessage() != null && Objects.equals(chat.getPinnedMessage().getId(), messageId);
        if (!alreadyPinned) {
            chat.setPinnedMessage(message);
            chatRepository.save(chat);
        }
        final String actorId = authentication.getName();
        final String otherId = getRecipientId(chat, authentication);
        Notification notification = notificationBuilder(NotificationType.PIN, chat.getId(), messageId, actorId, otherId)
                .pinnedMessageId(messageId)
                .build();
        registerAfterCommit(() -> {
            notificationService.sendNotification(otherId, notification);
            notificationService.sendNotification(actorId, notification);
        });
        log.info("Pinned message {} in chat {}", messageId, chat.getId());
        return new PinMessageResponse(chat.getId(), messageId);
    }

    @Transactional
    public PinMessageResponse unpinMessage(Long messageId, Authentication authentication) {
        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"));
        String chatId = message.getChat() != null ? message.getChat().getId() : null;
        Chat chat = requireParticipantChat(chatId, authentication);
        boolean wasPinned = chat.getPinnedMessage() != null && Objects.equals(chat.getPinnedMessage().getId(), messageId);
        Long currentPinnedId;
        if (wasPinned) {
            chat.setPinnedMessage(null);
            chatRepository.save(chat);
            currentPinnedId = null;
        } else {
            currentPinnedId = chat.getPinnedMessage() != null ? chat.getPinnedMessage().getId() : null;
        }
        final String actorId = authentication.getName();
        final String otherId = getRecipientId(chat, authentication);
        Notification notification = notificationBuilder(NotificationType.UNPIN, chat.getId(), messageId, actorId, otherId)
                .pinnedMessageId(currentPinnedId)
                .build();
        registerAfterCommit(() -> {
            notificationService.sendNotification(otherId, notification);
            notificationService.sendNotification(actorId, notification);
        });
        log.info("Unpinned message {} in chat {} (pinned now {})", messageId, chat.getId(), currentPinnedId);
        return new PinMessageResponse(chat.getId(), currentPinnedId);
    }

    private Notification.NotificationBuilder notificationBuilder(NotificationType type, String chatId, Long messageId,
                                                                 String senderId, String recipientId) {
        return Notification.builder()
                .chatId(chatId)
                .messageId(messageId)
                .senderId(senderId)
                .recipientId(recipientId)
                .type(type);
    }

    private void registerAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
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

    private String requireImageExtension(MultipartFile file) {
        byte[] header;
        try (InputStream content = file.getInputStream()) {
            header = content.readNBytes(FileUtils.IMAGE_SIGNATURE_LENGTH);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Could not read uploaded image");
        }
        return FileUtils.detectImageExtension(header)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Image uploads must be JPG, PNG, GIF or WebP"));
    }

    private MediaType resolveMediaContentType(Message message) {
        if (message.getType() == MessageType.AUDIO) {
            return MediaType.parseMediaType("audio/webm");
        }
        return MediaTypeFactory.getMediaType(message.getMediaFilePath())
                .orElse(MediaType.APPLICATION_OCTET_STREAM);
    }

    private Chat requireParticipantChat(String chatId, Authentication authentication) {
        Chat chat = chatRepository.findById(chatId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chat not found"));
        String userId = authentication.getName();
        if (chat.getSender() == null || chat.getRecipient() == null
                || (!userId.equals(chat.getSender().getId()) && !userId.equals(chat.getRecipient().getId()))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Chat not found");
        }
        return chat;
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
