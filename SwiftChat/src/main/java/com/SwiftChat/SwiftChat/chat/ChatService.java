package com.SwiftChat.SwiftChat.chat;

import com.SwiftChat.SwiftChat.user.User;
import com.SwiftChat.SwiftChat.user.UserRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ChatService {

    private final ChatRepository chatRepository;
    private final UserRepository userRepository;
    private final ChatMapper chatMapper;
    private final ChatFavoriteRepository chatFavoriteRepository;

    @Transactional(readOnly = true)
    public List<ChatResponse> getChatsByUserId(Authentication currentUser) {
        final String userId = currentUser.getName();
        List<Chat> chats = chatRepository.findChatsBySenderId(userId);
        Map<String, LocalDateTime> favorites = chatFavoriteRepository.findSummariesByUser(userId)
                .stream()
                .collect(Collectors.toMap(
                        ChatFavoriteSummary::getChatId,
                        ChatFavoriteSummary::getFavoritedAt
                ));
        return chats.stream()
                .map(chat -> chatMapper.toChatResponse(chat, userId, favorites.get(chat.getId())))
                .toList();
    }

    public String createChat(Authentication currentUser, String recipientId) {
        final String senderId = currentUser.getName();
        Optional<Chat> existingChat = chatRepository.findChatBySenderIdAndRecipientId(senderId, recipientId);
        if (existingChat.isPresent()) {
            return existingChat.get().getId();
        }
        User sender = userRepository.findUserByPublicId(senderId)
                .orElseThrow(() -> new EntityNotFoundException("User with id " + senderId + " not found"));
        User recipient = userRepository.findUserByPublicId(recipientId)
                .orElseThrow(() -> new EntityNotFoundException("User with id " + recipientId + " not found"));
        Chat chat = new Chat();
        chat.setSender(sender);
        chat.setRecipient(recipient);
        Chat savedChat = chatRepository.save(chat);
        return savedChat.getId();
    }

    @Transactional
    public LocalDateTime setFavorite(String chatId, boolean favorite, Authentication currentUser) {
        String userId = currentUser.getName();
        Chat chat = chatRepository.findById(chatId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chat not found"));
        if (!chat.getSender().getId().equals(userId) && !chat.getRecipient().getId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Chat not found");
        }
        Optional<ChatFavorite> existingFavorite = chatFavoriteRepository.findByUser_IdAndChat_Id(userId, chatId);
        if (favorite) {
            if (existingFavorite.isPresent()) {
                return existingFavorite.get().getCreatedDate();
            }
            User user = userRepository.findUserByPublicId(userId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
            chatFavoriteRepository.insertIfAbsent(UUID.randomUUID().toString(), chatId, user.getId(), LocalDateTime.now());
            return chatFavoriteRepository.findCreatedDateByUserAndChat(userId, chatId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "Favorite changed concurrently"));
        }
        chatFavoriteRepository.deleteByUserAndChat(userId, chatId);
        return null;
    }
}
