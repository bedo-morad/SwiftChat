package com.SwiftChat.SwiftChat.message;

import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/v1/messages")
@RequiredArgsConstructor
@Tag(name = "Message")
public class MessageController {

    private final MessageService messageService;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public void saveMessage(@RequestBody MessageRequest message) {
        messageService.saveMessage(message);
    }

    @PostMapping(value = "/upload-media",consumes = "multipart/form-data")
    @ResponseStatus(HttpStatus.CREATED)
    public void uploadMessage(
            @RequestParam("chatId") String chatId,
            @RequestParam(value = "messageType", required = false, defaultValue = "IMAGE") MessageType messageType,
            @Parameter()
            @RequestParam("file") MultipartFile file,
            Authentication authentication
    ) {
        messageService.uploadMessageMedia(chatId, file, messageType, authentication);
    }

    @PatchMapping
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void setMessagesToSeen(
            @RequestParam("chatId") String chatId,
            Authentication authentication
    ) {
        messageService.setMessagesToSeen(chatId, authentication);
    }

    @GetMapping("/chat/{chatId}")
    public ResponseEntity<List<MessageResponse>> getMessagesByChatId(
            @PathVariable("chatId") String chatId
    ) {
        return ResponseEntity.ok(messageService.findChatMessages(chatId));
    }

    @GetMapping("/{messageId}/media")
    public ResponseEntity<byte[]> getMessageMedia(
            @PathVariable("messageId") Long messageId,
            Authentication authentication
    ) {
        return messageService.getMessageMedia(messageId, authentication);
    }
}
