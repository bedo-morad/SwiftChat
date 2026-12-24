package com.SwiftChat.SwiftChat.chat;

import com.SwiftChat.SwiftChat.common.BaseAuditingEntity;
import com.SwiftChat.SwiftChat.message.Message;
import com.SwiftChat.SwiftChat.message.MessageState;
import com.SwiftChat.SwiftChat.message.MessageType;
import com.SwiftChat.SwiftChat.user.User;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.List;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
@Entity
@Table(name = "chat")
@NamedQuery(
        name = ChatConstants.FIND_CHAT_BY_SENDER_ID,
        query = "SELECT DISTINCT c FROM Chat c" +
                " WHERE sender.id = :senderId OR recipient.id = :senderId" +
                " ORDER BY createdDate DESC "
)
@NamedQuery(
        name = ChatConstants.FIND_CHAT_BY_SENDER_ID_AND_RECIPIENT_ID,
        query = "SELECT DISTINCT c FROM Chat c" +
                " WHERE (sender.id = :senderId AND recipient.id = :recipientId) " +
                "OR (sender.id = :recipientId AND recipient.id = :senderId)"
)
public class Chat extends BaseAuditingEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;
    @ManyToOne
    @JoinColumn(name = "sender_id")
    private User sender;
    @ManyToOne
    @JoinColumn(name = "recipient_id")
    private User recipient;
    @OneToMany(mappedBy = "chat", fetch = FetchType.EAGER)
    @OrderBy("createdDate DESC")
    private List<Message> messages;
    @ManyToOne
    @JoinColumn(name = "pinned_message_id")
    private Message pinnedMessage;

    @Transient
    public String getChatName(final String senderId) {
        if (recipient.getId().equals(senderId)) {
            return sender.getFirstName() + " " + sender.getLastName();
        }
        return recipient.getFirstName() + " " + recipient.getLastName();
    }
    @Transient
    public String getTargetChatName(final String senderId) {
        if (sender.getId().equals(senderId)) {
            return sender.getFirstName() + " " + sender.getLastName();
        }
        return recipient.getFirstName() + " " + recipient.getLastName();
    }

    @Transient
    public boolean isOtherParticipantOnline(final String userId) {
        if (recipient.getId().equals(userId)) {
            return sender.isUserOnline();
        }
        return recipient.isUserOnline();
    }

    @Transient
    public long getUnreadMessagesCount(final String senderId) {
        return messages
                .stream()
                .filter(m -> m.getRecipientId().equals(senderId))
                .filter(m -> m.getState().equals(MessageState.SENT))
                .count();
    }

    @Transient
    public String getLastMessage() {
        if (messages != null && !messages.isEmpty()) {
            if (messages.get(0).getType() == MessageType.AUDIO) {
                return "Voice message";
            }
            if (messages.get(0).getType() != MessageType.TEXT) {
                return "Attachment";
            }
            return messages.get(0).getContent();
        }
        return null;
    }

    @Transient
    public LocalDateTime getLastMessageTime() {
        if (messages != null && !messages.isEmpty()) {
            return messages.get(0).getCreatedDate();
        }
        return null;
    }
}
