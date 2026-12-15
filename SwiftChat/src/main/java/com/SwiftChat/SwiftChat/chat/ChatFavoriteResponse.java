package com.SwiftChat.SwiftChat.chat;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDateTime;

public record ChatFavoriteResponse(@Schema(nullable = true) LocalDateTime favoritedAt) {
}
