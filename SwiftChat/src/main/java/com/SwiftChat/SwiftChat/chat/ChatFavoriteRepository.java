package com.SwiftChat.SwiftChat.chat;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ChatFavoriteRepository extends JpaRepository<ChatFavorite, String> {

    List<ChatFavorite> findByUser_Id(String userId);

    Optional<ChatFavorite> findByUser_IdAndChat_Id(String userId, String chatId);
}
