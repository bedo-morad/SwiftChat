package com.SwiftChat.SwiftChat.chat;

import com.SwiftChat.SwiftChat.common.BaseAuditingEntity;
import com.SwiftChat.SwiftChat.user.User;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
@Entity
@Table(name = "chat_favorite", uniqueConstraints = @UniqueConstraint(
        name = "uk_chat_favorite_user_chat",
        columnNames = {"user_id", "chat_id"}
))
public class ChatFavorite extends BaseAuditingEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;
    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    private User user;
    @ManyToOne
    @JoinColumn(name = "chat_id", nullable = false)
    private Chat chat;
}
