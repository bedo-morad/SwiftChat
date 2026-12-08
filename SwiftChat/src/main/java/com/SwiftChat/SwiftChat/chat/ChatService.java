package com.SwiftChat.SwiftChat.chat;

import com.SwiftChat.SwiftChat.user.User;
import com.SwiftChat.SwiftChat.user.UserRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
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
        Map<String, LocalDateTime> favorites = chatFavoriteRepository.findByUser_Id(userId)
                .stream()
                .collect(Collectors.toMap(
                        favorite -> favorite.getChat().getId(),
                        ChatFavorite::getCreatedDate
                ));
        return chats.stream()
                .map(chat -> chatMapper.toChatResponse(chat, userId, favorites.get(chat.getId())))
                .toList();
    }

    public String createChat(String senderId, String recipientId) {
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
}
