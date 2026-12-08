package com.SwiftChat.SwiftChat.chat;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface ChatFavoriteRepository extends JpaRepository<ChatFavorite, String> {

    @Query("""
            select favorite.chat.id as chatId, favorite.createdDate as favoritedAt
            from ChatFavorite favorite
            where favorite.user.id = :userId
            """)
    List<ChatFavoriteSummary> findSummariesByUser(@Param("userId") String userId);

    Optional<ChatFavorite> findByUser_IdAndChat_Id(String userId, String chatId);

    @Query("select favorite.createdDate from ChatFavorite favorite where favorite.user.id = :userId and favorite.chat.id = :chatId")
    Optional<LocalDateTime> findCreatedDateByUserAndChat(@Param("userId") String userId, @Param("chatId") String chatId);

    @Modifying
    @Transactional
    @Query(value = """
            insert into chat_favorite (id, chat_id, created_date, user_id)
            values (:id, :chatId, :createdDate, :userId)
            on conflict (user_id, chat_id) do nothing
            """, nativeQuery = true)
    int insertIfAbsent(
            @Param("id") String id,
            @Param("chatId") String chatId,
            @Param("userId") String userId,
            @Param("createdDate") LocalDateTime createdDate
    );

    @Modifying
    @Transactional
    @Query("delete from ChatFavorite favorite where favorite.user.id = :userId and favorite.chat.id = :chatId")
    int deleteByUserAndChat(@Param("userId") String userId, @Param("chatId") String chatId);
}
